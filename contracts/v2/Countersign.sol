// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface ISafe {
    function nonce() external view returns (uint256);
    function masterCopy() external view returns (address);
    function getStorageAt(uint256 offset, uint256 length) external view returns (bytes memory);
    function getModulesPaginated(address start, uint256 pageSize) external view returns (address[] memory, address);
    function checkSignatures(bytes32 dataHash, bytes calldata data, bytes calldata signatures) external view;
}

/// @notice Fallback handler of a protected Safe. Holds no state. A Safe forwards unknown calls from ANYONE to its
/// handler with msg.sender == Safe, so this must stay a separate contract with view/pure functions only.
contract CountersignHandler {
    Countersign internal immutable CORE = Countersign(msg.sender);

    /// @dev signature = owner signatures || post-quantum tail. Owners alone are never enough while protected.
    function isValidSignature(bytes32 hash, bytes calldata signature) external view returns (bytes4) {
        return CORE.isValidMessage(msg.sender, hash, signature) ? bytes4(0x1626ba7e) : bytes4(0xffffffff);
    }

    /// @dev The older form, which Safe 1.3.0 and 1.4.1 use when this Safe is one of their owners. `data` hashes to the
    /// parent's transaction hash, so signers see the same hash as with a 1.5.0 parent.
    function isValidSignature(bytes calldata data, bytes calldata signature) external view returns (bytes4) {
        return CORE.isValidMessage(msg.sender, keccak256(data), signature) ? bytes4(0x20c13b0b) : bytes4(0xffffffff);
    }

    function onERC721Received(address, address, uint256, bytes calldata) external pure returns (bytes4) {
        return this.onERC721Received.selector;
    }

    function onERC1155Received(address, address, uint256, uint256, bytes calldata) external pure returns (bytes4) {
        return this.onERC1155Received.selector;
    }

    function onERC1155BatchReceived(address, address, uint256[] calldata, uint256[] calldata, bytes calldata)
        external
        pure
        returns (bytes4)
    {
        return this.onERC1155BatchReceived.selector;
    }

    function supportsInterface(bytes4 id) external pure returns (bool) {
        return id == 0x01ffc9a7 || id == 0x150b7a02 || id == 0x4e2312e0;
    }
}

/// @title Countersign v2
/// @notice Adds a post-quantum factor to an existing Safe. Owners sign as before; a transaction then runs only if
/// - a quorum of ML-DSA-65 approvers, or the SLH-DSA paper key alone, approved exactly that transaction, or
/// - it fits a rule that was itself approved that way (a payee budget or a standing order), or
/// - it is an exit that waited in public while nobody holding a post-quantum key objected.
/// Authority: yes needs a quorum, no needs one key, paper outranks phones, owners and post-quantum keys acting together
/// outrank everything. No owner, no upgrade, no pause, no fee. UNAUDITED: use small amounts only.
/// @dev Limits, by design:
/// - An approver who approves a bad transaction, rule or message is not protected. The device must decode it.
/// - Token allowances and permits given before setup are outside any Safe guard.
/// - On Safe 1.3.0 and 1.4.1 a module planted before setup cannot be seen on-chain (`level` returns 1, not 2).
/// - Transactions the owners signed but never executed count as acting together once an approver completes them. Each can
///   restart QUIET and VETO_LIFE once, so do not leave signed transactions lying around.
/// - Messages count only as owner signatures plus a post-quantum tail. Safe's on-chain signMessage has no effect while
///   the handler is set, also for messages signed before setup: a thief could have planted one.
/// - The OKX account in a key set names the domain its owner signs in. It is a label, not proof of who owns the account.
/// - If owner keys are stolen, the post-quantum side must get the owners to move funds within VETO_LIFE of its first
///   veto. Unlimited vetoes would instead let one hostile post-quantum key freeze a Safe for ever.
/// - If X Layer disabled both verifiers nobody could approve or veto, and owners alone would win after the exit delay.
contract Countersign {
    // One slot per Safe. Everything the hot path needs is in it.
    struct State {
        address policy; // immutable key set, see `enroll`. Zero = not protected.
        uint32 generation; // rises whenever keys change or the Safe leaves. Nothing granted earlier survives that.
        uint32 lastJoint; // last time owners AND post-quantum keys acted together
        uint32 contestedSince; // first veto after lastJoint. Vetoes stop working VETO_LIFE later.
    }

    // One slot, and only one per Safe. See `pendingEscape`.
    struct Escape {
        address newPolicy; // zero = remove the guard
        uint32 queuedAt;
        uint32 readyAt;
    }

    // One slot. A payee budget counts token units, a standing order counts runs.
    struct Rule {
        uint96 cap; // per period
        uint96 used;
        uint24 window; // index of the period `used` belongs to
        uint24 lastDay; // last UTC day (since 1970) on which the rule works
        Period period;
    }

    enum Period {
        Day,
        Week, // Monday to Sunday
        Month // calendar month
    }

    enum Action {
        Enroll,
        Transaction,
        Transactions,
        Message,
        Refuse,
        Veto
    }

    address internal constant ML_DSA = 0x786C617965720000000000000000000000000100;
    address internal constant SLH_DSA = 0x786C617965720000000000000000000000000101;
    uint256 internal constant ML_PK = 1952;
    uint256 internal constant ML_SIG = 3309;
    uint256 internal constant SLH_SIG = 7856;
    uint256 internal constant HEAD = 54; // safe(20) threshold(1) count(1) paperKey(32)
    uint256 internal constant ENTRY = 20 + ML_PK; // okxAccount(20, zero = raw key) mlDsaKey(1952)
    uint256 internal constant MAX_APPROVERS = 8;
    bytes4 internal constant MAGIC = "CSv2";
    bytes4 internal constant EXEC = 0x6a761202; // Safe.execTransaction

    /// @dev MultiSendCallOnly 1.4.1, 1.3.0 (two deployments) and 1.5.0: immutable code that can only make ordinary calls.
    address internal constant BATCH_141 = 0x9641d764fc13c8B624c04430C7356C1C7C8102e2;
    address internal constant BATCH_130 = 0x40A2aCCbd92BCA938b02010E17A5b8929b49130D;
    address internal constant BATCH_130_EIP155 = 0xA1dabEF33b3B82c7814B6D82A79e50F4AC44102B;
    address internal constant BATCH_150 = 0xA83c336B20401Af773B6219BA5027174338D1836;

    uint256 internal constant GUARD_SLOT = 0x4a204f620c8c5ccdca3fd54d003badd85ba500436a431f0cbda4f558c93c34c8;
    uint256 internal constant HANDLER_SLOT = 0x6c9a6c4a39284e37ed1cf53d337577d14212a4870fb976a4366c693b939918d5;
    uint256 internal constant MODULE_GUARD_SLOT = 0xb104e0b93118902c651344349b610029d694cfdec91c589c91ebafbcd0289947;

    bytes32 internal constant DOMAIN_TYPEHASH = keccak256("EIP712Domain(uint256 chainId,address verifyingContract)");
    bytes32 internal constant SAFE_TX_TYPEHASH = 0xbb8310d486368db6bd6f849402fdd73ad53d316b5a4b2644ad6efe0f941286d8;
    bytes32 internal constant SAFE_MSG_TYPEHASH = 0x60b3cbf8b4a223d68d641b3b6ddf9a298e7f33710cf3d3a9d1146b5a6150fbca;
    bytes32 internal constant DECISION_TYPEHASH =
        keccak256("Decision(address safe,address policy,uint32 generation,uint8 action,bytes32 subject,uint48 validUntil)");
    bytes32 internal constant ESCAPE_TYPEHASH =
        keccak256("Escape(address safe,address newPolicy,uint256 since,uint48 deadline)");
    bytes32 internal constant OKX_DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 internal constant OKX_MESSAGE_TYPEHASH =
        keccak256("SmartWalletMessage(bytes32 hash,uint48 validUntil,address walletImpl)");

    // decision word: validUntil(48) | BY_PAPER | NO_PHONE | NO_PAPER | generation from bit GENERATION up
    uint256 internal constant BY_PAPER = 1 << 48;
    uint256 internal constant NO_PHONE = 1 << 49;
    uint256 internal constant NO_PAPER = 1 << 50;
    uint256 internal constant GENERATION = 64;

    uint256 public constant NOTICE = 7 days; // shortest wait of any escape
    uint256 public constant QUIET = 30 days; // and never sooner than this after the last approved transaction
    uint256 public constant WINDOW = 7 days;
    uint256 public constant VETO_LIFE = 30 days;

    address public immutable HANDLER = address(new CountersignHandler());

    mapping(address safe => State) public state;
    /// @notice Escapes queued up to this moment are void.
    mapping(address safe => uint256) public vetoedAt;
    mapping(address policy => mapping(bytes32 safeTxHash => uint256)) internal decisions; // see `decision`
    /// @dev The last request, also when it is void or used. Read `pendingEscape` instead.
    mapping(address safe => Escape) public escapes;
    /// @dev See `payeeRule` and `orderRule`.
    mapping(bytes32 ruleId => Rule) public rules;

    event Enrolled(address indexed safe, address indexed policy);
    event Protected(address indexed safe, address indexed policy);
    /// @notice Owners and post-quantum keys executed together. signers: 0 = paper key, 1..255 = bitmap
    /// of approvers, type(uint256).max = approved earlier, see Decided.
    event Countersigned(address indexed safe, bytes32 indexed safeTxHash, uint256 signers);
    event Decided(address indexed safe, bytes32 indexed safeTxHash, uint256 decision, uint8 signers);
    event EscapeQueued(address indexed safe, address indexed newPolicy, uint256 readyAt);
    event Vetoed(address indexed safe, uint256 vetoPowerEndsAt, uint8 signers);
    event EscapeUsed(address indexed safe, address indexed newPolicy);
    event PayeeSet(address indexed safe, address indexed token, address indexed to, uint96 cap, Period period, uint24 lastDay);
    event OrderSet(address indexed safe, bytes32 indexed ruleId, uint96 runs, Period period, uint24 lastDay);
    /// @notice Owners used a rule without a post-quantum key. amount: token units, or 1 for a run of a standing order.
    event RuleUsed(address indexed safe, bytes32 indexed ruleId, uint256 amount);
    event Left(address indexed safe);

    error BadPolicy();
    error BadRule();
    error BadCall();
    error NotExecuted();
    error BadSignature();
    error BadOwnerSignatures();
    error Expired();
    error Refused();
    error NotProtected();
    error UnknownSafe();
    error WrongGuard();
    error WrongHandler();
    error ModulesPossible();
    error AlreadyQueued();
    error VetoPowerEnded();
    error AlreadyVetoed();
    error PostQuantumApprovalRequired();

    // ------------------------------------------------------------------ policy

    /// @notice Publish a key set. body = safe(20) t(1) n(1) paperKey(32) then n * [okxAccount(20) mlDsaKey(1952)],
    /// ML-DSA keys in ascending keccak order. proofs = paper signature then one signature per approver.
    /// @dev The policy address is CREATE2 of its own content, so an address commits to every key and to the threshold.
    /// Every key signs that address, through the same code path that approvals use later.
    function enroll(bytes calldata body, bytes calldata proofs) external returns (address policy) {
        if (body.length < HEAD) revert BadPolicy();
        address safe = address(bytes20(body));
        uint256 t = uint8(body[20]);
        uint256 n = uint8(body[21]);
        if (safe == address(0) || t == 0 || t > n || n > MAX_APPROVERS || body.length != HEAD + n * ENTRY) revert BadPolicy();
        bytes32 last;
        for (uint256 i; i < n; ++i) {
            bytes32 h = keccak256(body[HEAD + i * ENTRY + 20:HEAD + (i + 1) * ENTRY]);
            if (h <= last) revert BadPolicy(); // one device must never count twice
            last = h;
        }
        bytes memory init = abi.encodePacked(_prefix(body.length + 1), body);
        policy = _create2Address(keccak256(init));
        if (policy.code.length != 0) return policy;
        assembly {
            policy := create2(0, add(init, 32), mload(init), 0)
        }
        if (policy == address(0)) revert BadPolicy();

        bytes32 m = _digest(safe, policy, 0, Action.Enroll, 0, 0);
        if (proofs.length < SLH_SIG || !_slhDsa(bytes32(body[22:54]), proofs[:SLH_SIG], m)) revert BadSignature();
        if (_approvers(policy, (1 << n) - 1, proofs[SLH_SIG:], m) != n) revert BadSignature();
        emit Enrolled(safe, policy);
    }

    /// @notice Called by the Safe, last in the install batch, or later to rotate keys.
    function configure(address policy) external {
        address safe = msg.sender;
        bytes32 c = safe.codehash;
        // Only genuine Safe proxies answer masterCopy() themselves; that makes every later answer trustworthy.
        if (
            c != 0xb89c1b3bdf2cf8827818646bce9a8f6e372885f8c55e5c07acbd307cb133b000 // 1.3.0
                && c != 0xd7d408ebcd99b2b70be43e20253d6d92a8ea8fab29bd3be7f55b10032331fb4c // 1.4.1
                && c != 0x4e381985ca68b3e5d27b4425fa581c19cf33146d3f887a3cfca96f55528ea46f // 1.5.0
        ) revert UnknownSafe();
        if (!_isPolicyOf(policy, safe)) revert BadPolicy();
        if (_slot(safe, GUARD_SLOT) != address(this)) revert WrongGuard();
        _assertShape(safe);
        State memory s = state[safe];
        state[safe] = State(policy, s.policy == address(0) ? s.generation : s.generation + 1, uint32(block.timestamp), 0);
        emit Protected(safe, policy);
    }

    // --------------------------------------------------------------- decisions

    /// @notice Approve and execute in one transaction. Anyone may submit; nothing is stored.
    /// @param safeTxHash what the approvers signed. The guard recomputes the hash of what really runs and compares.
    /// @param call_ a complete `execTransaction` call. Nothing else is ever forwarded.
    function execute(address safe, bytes32 safeTxHash, bytes calldata proof, bytes calldata call_) external {
        (address policy, uint256 gen) = _policy(safe);
        if (call_.length < 4 || bytes4(call_) != EXEC) revert BadCall();
        (bool paper,) = _verify(safe, policy, gen, Action.Transaction, safeTxHash, proof, true);
        if (_isNo(_decision(policy, gen, safeTxHash), paper)) revert Refused();
        emit Countersigned(safe, safeTxHash, uint8(proof[0]));
        assembly ("memory-safe") {
            // Another approval for this Safe is on its way in the same call stack: running inside it would hide its failure.
            if tload(safe) {
                mstore(0, 0xec84b1da)
                revert(28, 4)
            }
            tstore(safe, safeTxHash)
            let p := mload(0x40)
            calldatacopy(p, call_.offset, call_.length)
            if iszero(call(gas(), safe, 0, p, call_.length, 0, 0)) {
                returndatacopy(p, 0, returndatasize())
                revert(p, returndatasize())
            }
            // The guard clears this when it meets the approved transaction. Still set: something else ran instead.
            if tload(safe) {
                mstore(0, 0xec84b1da)
                revert(28, 4)
            }
        }
    }

    /// @notice Record approvals ahead of time, for wallets that call the Safe directly (such as the Safe web app).
    /// One signature may cover many transactions. Anyone may submit.
    function approve(address safe, bytes32[] calldata hashes, bytes calldata proof) external {
        (address policy, uint256 gen) = _policy(safe);
        bytes32 subject = hashes.length == 1 ? hashes[0] : keccak256(abi.encodePacked(hashes));
        (bool paper, uint256 until) =
            _verify(safe, policy, gen, hashes.length == 1 ? Action.Transaction : Action.Transactions, subject, proof, true);
        for (uint256 i; i < hashes.length; ++i) {
            uint256 d = _decision(policy, gen, hashes[i]);
            if (_isNo(d, paper)) revert Refused();
            // A phone may not touch a live paper approval. Replaying an older approval of the same kind cannot shorten a
            // newer one.
            bool stored = d & BY_PAPER != 0; // by paper
            if ((stored || !paper) && uint48(d) >= (stored && !paper ? block.timestamp : until)) continue;
            d = (d & (NO_PHONE | NO_PAPER)) | until | (paper ? BY_PAPER : 0) | gen << GENERATION;
            decisions[policy][hashes[i]] = d;
            emit Decided(safe, hashes[i], d, uint8(proof[0]));
        }
    }

    /// @notice Refuse to approve a transaction or message, for good. One key is enough. A phone cannot refuse what paper
    /// approves. This does not stop a payment that fits a live rule: owners can still send it. Remove the rule or veto.
    function refuse(address safe, bytes32 hash, bytes calldata proof) external {
        (address policy, uint256 gen) = _policy(safe);
        (bool paper,) = _verify(safe, policy, gen, Action.Refuse, hash, proof, false);
        uint256 d = _decision(policy, gen, hash) | (paper ? NO_PAPER : NO_PHONE) | gen << GENERATION;
        decisions[policy][hash] = d;
        emit Decided(safe, hash, d, uint8(proof[0]));
    }

    // ------------------------------------------------------------------ escape

    /// @notice All post-quantum keys lost: owners announce new keys, or removal (newPolicy = 0). Needs the Safe's full
    /// owner threshold off-chain, so one stolen owner key cannot start the clock and no Safe nonce is used.
    /// @dev Any post-quantum approved transaction voids it. A Safe that approves something at least once every QUIET
    /// period therefore needs nobody watching.
    /// @param deadline at most NOTICE ahead. A request stays open longer than that, so its public signatures can never
    /// start a second one after the owners let the first lapse.
    function queueEscape(address safe, address newPolicy, uint48 deadline, bytes calldata ownerSignatures) external {
        State memory s = state[safe];
        if (s.policy == address(0)) revert NotProtected();
        if (newPolicy != address(0) && !_isPolicyOf(newPolicy, safe)) revert BadPolicy();
        uint256 since = _floor(safe, s);
        Escape memory e = escapes[safe];
        // An open request cannot be replaced: whoever holds the owner keys must not restart or swap it silently.
        if (block.timestamp <= since || (e.queuedAt > since && block.timestamp <= e.readyAt + WINDOW)) revert AlreadyQueued();
        if (block.timestamp > deadline || deadline > block.timestamp + NOTICE) revert Expired();
        bytes32 h = keccak256(abi.encode(ESCAPE_TYPEHASH, safe, newPolicy, since, deadline));
        if (!_ownersSigned(safe, abi.encodePacked(hex"1901", _domain(address(this)), h), ownerSignatures)) {
            revert BadOwnerSignatures();
        }
        uint256 ready = block.timestamp + NOTICE;
        uint256 quiet = uint256(s.lastJoint) + QUIET;
        if (ready < quiet) ready = quiet;
        escapes[safe] = Escape(newPolicy, uint32(block.timestamp), uint32(ready));
        emit EscapeQueued(safe, newPolicy, ready);
    }

    /// @notice Void the queued escape and freeze every rule until the next approved transaction, including one that was
    /// approved BEFORE this veto. One key is enough. The first veto starts a clock: within
    /// VETO_LIFE the two factors must act together once, otherwise vetoes stop. A lone hostile key can only delay.
    function veto(address safe, bytes calldata proof) external {
        State memory s = state[safe];
        if (s.policy == address(0)) revert NotProtected();
        if (s.contestedSince > s.lastJoint) {
            if (block.timestamp > s.contestedSince + VETO_LIFE) revert VetoPowerEnded();
        } else {
            s.contestedSince = uint32(block.timestamp > s.lastJoint ? block.timestamp : s.lastJoint + 1);
        }
        // Every veto moves the floor it was signed for, even within one second, so nobody can send the same one again.
        // The floor never runs further ahead than one second.
        uint256 since = _floor(safe, s);
        if (since > block.timestamp) revert AlreadyVetoed();
        _verify(safe, s.policy, s.generation, Action.Veto, bytes32(since), proof, false);
        vetoedAt[safe] = block.timestamp > since ? block.timestamp : since + 1;
        state[safe] = s;
        emit Vetoed(safe, s.contestedSince + VETO_LIFE, uint8(proof[0]));
    }

    // ------------------------------------------------------------------- rules

    /// @notice Called by the Safe, so it needs approval: from now on owners alone may pay `to` up to `cap` per period.
    /// @param token zero = OKB  @param cap zero removes the rule
    function setPayee(address token, address to, uint96 cap, Period period, uint24 lastDay) external {
        if (to == address(0) || token == msg.sender || token == address(this)) revert BadRule();
        _policy(msg.sender);
        _setRule(payeeRule(msg.sender, token, to), cap, period, lastDay);
        emit PayeeSet(msg.sender, token, to, cap, period, lastDay);
    }

    /// @notice Called by the Safe: owners alone may repeat one exact call, such as a monthly payroll batch, `runs` times
    /// per period. Takes the whole call rather than its hash, so approvers can be shown what they allow.
    function setOrder(address to, uint256 value, bytes calldata data, uint8 operation, uint96 runs, Period period, uint24 lastDay)
        external
    {
        // Calls that change protection always need a fresh approval, and a delegatecall must not reach code that can change.
        if (to == msg.sender || to == address(this) || operation > 1 || (operation == 1 && !_isBatch(to))) revert BadRule();
        if (operation == 1) _assertPlainBatch(data);
        _policy(msg.sender);
        bytes32 id = orderRule(msg.sender, to, value, data, operation);
        _setRule(id, runs, period, lastDay);
        emit OrderSet(msg.sender, id, runs, period, lastDay);
    }

    /// @dev A standing batch may never reach the Safe or this contract, or owners alone could later drop protection.
    /// MultiSendCallOnly 1.5.0 reads a zero address as the Safe itself. Exactly one encoding is accepted.
    function _assertPlainBatch(bytes calldata data) internal view {
        if (data.length < 68 || bytes4(data) != 0x8d80ff0a || uint256(bytes32(data[4:])) != 32) revert BadRule();
        uint256 end = uint256(bytes32(data[36:]));
        if (end == 0 || end > data.length - 68) revert BadRule();
        end += 68;
        uint256 i = 68;
        while (i < end) {
            if (end - i < 85) revert BadRule();
            address to = address(bytes20(data[i + 1:]));
            uint256 n = uint256(bytes32(data[i + 53:]));
            if (data[i] != 0 || to == address(0) || to == msg.sender || to == address(this) || n > end - i - 85) revert BadRule();
            i += 85 + n;
        }
    }

    function payeeRule(address safe, address token, address to) public view returns (bytes32) {
        return _payeeRule(safe, state[safe].generation, token, to);
    }

    function orderRule(address safe, address to, uint256 value, bytes calldata data, uint8 operation)
        public
        view
        returns (bytes32)
    {
        return _orderRule(safe, state[safe].generation, to, value, data, operation);
    }

    /// @notice What a rule still allows in the current period, before considering a veto.
    function remaining(bytes32 ruleId) external view returns (uint256) {
        Rule memory r = rules[ruleId];
        if (block.timestamp / 1 days > r.lastDay) return 0;
        return r.window == _window(r.period) ? (r.cap > r.used ? r.cap - r.used : 0) : r.cap;
    }

    // ------------------------------------------------------------------- guard

    function checkTransaction(
        address to,
        uint256 value,
        bytes calldata data,
        uint8 operation,
        uint256 safeTxGas,
        uint256,
        uint256 gasPrice,
        address,
        address payable,
        bytes calldata,
        address
    ) external {
        State memory s = state[msg.sender];
        if (s.policy == address(0)) return; // guard on, keys not set yet
        bytes32 h = _safeTxHash(data);

        // Only a delegatecall or a call to the Safe itself can change the Safe. Re-check its shape after those.
        if (operation != 0 || to == msg.sender) {
            assembly {
                mstore(0, h)
                mstore(32, caller())
                tstore(keccak256(0, 64), 1)
            }
        }

        if (_approved(s.policy, s.generation, h)) {
            // Voids a queued escape and ends a freeze, also when the veto came in this very second.
            (state[msg.sender].lastJoint, state[msg.sender].contestedSince) = (uint32(block.timestamp), 0);
            return;
        }
        // Without approval: no refunds, and safeTxGas = 0 so a failing inner call reverts everything.
        if (gasPrice == 0 && safeTxGas == 0) {
            bool frozen = s.contestedSince > s.lastJoint;
            if (!frozen && _useRule(s.generation, to, value, data, operation)) return;
            if (operation == 0 && value == 0 && _useEscape(s, to, data)) return;
        }
        revert PostQuantumApprovalRequired();
    }

    function checkAfterExecution(bytes32 h, bool) external {
        bool changed;
        assembly {
            mstore(0, h)
            mstore(32, caller())
            let k := keccak256(0, 64)
            changed := tload(k)
            if changed { tstore(k, 0) }
        }
        if (!changed || state[msg.sender].policy == address(0)) return;
        if (_slot(msg.sender, GUARD_SLOT) == address(this)) return _assertShape(msg.sender);
        state[msg.sender] = State(address(0), state[msg.sender].generation + 1, 0, 0);
        emit Left(msg.sender);
    }

    /// @notice Safe 1.5.0 asks here before any module acts. Refused while protected, listed or hidden module alike.
    function checkModuleTransaction(address, uint256, bytes calldata, uint8, address) external view returns (bytes32) {
        if (state[msg.sender].policy != address(0)) revert PostQuantumApprovalRequired();
        return 0;
    }

    function checkAfterModuleExecution(bytes32, bool) external pure {}

    function supportsInterface(bytes4 id) external pure returns (bool) {
        return id == 0xe6d7a83a || id == 0x58401ed8 || id == 0x01ffc9a7;
    }

    // ------------------------------------------------------------------- views

    /// @notice ERC-1271 for the handler: owners' threshold plus a post-quantum quorum. After leaving, owners only.
    function isValidMessage(address safe, bytes32 hash, bytes calldata signature) external view returns (bool) {
        (address policy, uint256 gen) = (state[safe].policy, state[safe].generation);
        if (policy != address(0)) {
            (bool has, bytes calldata proof) = _tail(signature);
            if (!has) return false;
            (bool paper,) = _verify(safe, policy, gen, Action.Message, hash, proof, true);
            if (_isNo(_decision(policy, gen, hash), paper)) return false;
        }
        bytes32 h = keccak256(abi.encode(SAFE_MSG_TYPEHASH, keccak256(abi.encode(hash))));
        return _ownersSigned(safe, abi.encodePacked(hex"1901", _domain(safe), h), signature);
    }

    /// @notice 0 = not protected, 1 = protected but modules planted before setup cannot be ruled out, 2 = full (1.5.0)
    function level(address safe) external view returns (uint256) {
        if (state[safe].policy == address(0) || _slot(safe, GUARD_SLOT) != address(this)) return 0;
        try this.checkShape(safe) {
            return _slot(safe, MODULE_GUARD_SLOT) == address(this) ? 2 : 1;
        } catch {
            return 0;
        }
    }

    /// @notice Reverts with the reason if the Safe could be moved around this guard.
    function checkShape(address safe) external view {
        _assertShape(safe);
    }

    /// @notice The exit that is waiting or usable now. readyAt = 0: none.
    function pendingEscape(address safe) external view returns (address newPolicy, uint256 readyAt) {
        State memory s = state[safe];
        Escape memory e = escapes[safe];
        if (s.policy != address(0) && e.queuedAt > _floor(safe, s) && block.timestamp <= e.readyAt + WINDOW) {
            return (e.newPolicy, e.readyAt);
        }
    }

    /// @notice What the current keys have recorded about a transaction or message, see BY_PAPER and the bits after it.
    function decision(address safe, bytes32 hash) external view returns (uint256) {
        return _decision(state[safe].policy, state[safe].generation, hash);
    }

    /// @notice What a post-quantum key signs now. Enrolment is always signed for generation 0.
    function digest(address safe, address policy, Action action, bytes32 subject, uint256 validUntil)
        public
        view
        returns (bytes32)
    {
        return _digest(safe, policy, action == Action.Enroll ? 0 : state[safe].generation, action, subject, validUntil);
    }

    // --------------------------------------------------------------- internals

    function _digest(address safe, address policy, uint256 gen, Action action, bytes32 subject, uint256 validUntil)
        internal
        view
        returns (bytes32)
    {
        bytes32 h = keccak256(abi.encode(DECISION_TYPEHASH, safe, policy, gen, action, subject, validUntil));
        return keccak256(abi.encodePacked(hex"1901", _domain(address(this)), h));
    }

    function _policy(address safe) internal view returns (address p, uint256 gen) {
        State memory s = state[safe];
        (p, gen) = (s.policy, s.generation);
        if (p == address(0)) revert NotProtected();
    }

    function _floor(address safe, State memory s) internal view returns (uint256) {
        uint256 v = vetoedAt[safe];
        return s.lastJoint > v ? s.lastJoint : v;
    }

    /// @dev Records of an earlier generation count as none, even if the same keys come back.
    function _decision(address policy, uint256 gen, bytes32 hash) internal view returns (uint256 d) {
        d = decisions[policy][hash];
        if (d >> GENERATION != gen) d = 0;
    }

    function _isBatch(address to) internal pure returns (bool) {
        return to == BATCH_141 || to == BATCH_150 || to == BATCH_130 || to == BATCH_130_EIP155;
    }

    function _payeeRule(address safe, uint256 gen, address token, address to) internal pure returns (bytes32) {
        return keccak256(abi.encode(safe, gen, token, to));
    }

    function _orderRule(address safe, uint256 gen, address to, uint256 value, bytes calldata data, uint8 operation)
        internal
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(safe, gen, to, value, keccak256(data), operation));
    }

    function _isNo(uint256 d, bool paper) internal pure returns (bool) {
        return d & (paper ? NO_PAPER : NO_PAPER | NO_PHONE) != 0;
    }

    function _approved(address policy, uint256 gen, bytes32 h) internal returns (bool) {
        bool proven;
        assembly ("memory-safe") {
            proven := eq(tload(caller()), h)
            if proven { tstore(caller(), 0) }
        }
        if (proven) return true;
        uint256 d = _decision(policy, gen, h);
        if (uint48(d) < block.timestamp || _isNo(d, d & BY_PAPER != 0)) return false;
        delete decisions[policy][h]; // the nonce is spent, so the record is worthless: take the refund
        emit Countersigned(msg.sender, h, type(uint256).max);
        return true;
    }

    function _useRule(uint256 gen, address to, uint256 value, bytes calldata data, uint8 operation) internal returns (bool) {
        if (operation == 0) {
            if (data.length == 0) {
                if (_take(_payeeRule(msg.sender, gen, address(0), to), value)) return true;
            } else if (to != address(0) && data.length == 68 && value == 0 && bytes4(data) == 0xa9059cbb) {
                uint256 payee = uint256(bytes32(data[4:36]));
                bytes32 id = _payeeRule(msg.sender, gen, to, address(uint160(payee)));
                if (payee >> 160 == 0 && _take(id, uint256(bytes32(data[36:68])))) return true;
            }
        }
        return _take(_orderRule(msg.sender, gen, to, value, data, operation), 1);
    }

    /// @dev Zero is refused: free transactions would let a thief burn Safe nonces and stall the team's own payment.
    function _take(bytes32 id, uint256 amount) internal returns (bool) {
        Rule memory r = rules[id];
        if (amount == 0 || amount > r.cap || block.timestamp / 1 days > r.lastDay) return false;
        uint24 w = _window(r.period);
        if (r.window != w) (r.window, r.used) = (w, 0);
        if (r.used + amount > r.cap) return false;
        r.used += uint96(amount);
        rules[id] = r;
        emit RuleUsed(msg.sender, id, amount);
        return true;
    }

    /// @dev An edit keeps what was used in the rule's current period, also when it changes the kind of period, so one edit
    /// never reopens a spent budget. It starts again when the new period turns.
    function _setRule(bytes32 id, uint96 cap, Period period, uint24 lastDay) internal {
        if (cap != 0 && lastDay < block.timestamp / 1 days) revert BadRule();
        Rule memory r = rules[id];
        rules[id] = Rule(cap, r.window == _window(r.period) ? r.used : 0, _window(period), lastDay, period);
    }

    function _window(Period period) internal view returns (uint24) {
        uint256 day = block.timestamp / 1 days;
        if (period == Period.Day) return uint24(day);
        if (period == Period.Week) return uint24((day + 3) / 7); // 1 Jan 1970 was a Thursday
        // Months since 1 Mar 0000 in the proleptic Gregorian calendar (Hinnant, days_from_civil).
        uint256 z = day + 719468;
        uint256 doe = z % 146097;
        uint256 yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
        uint256 doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
        return uint24((z / 146097 * 400 + yoe) * 12 + (5 * doy + 2) / 153);
    }

    function _useEscape(State memory s, address to, bytes calldata data) internal returns (bool) {
        if (data.length != 36) return false;
        address target = address(uint160(uint256(bytes32(data[4:36]))));
        if (to == msg.sender) {
            if (bytes4(data) != 0xe19a9dd9 || bytes32(data[4:36]) != 0) return false; // setGuard(0)
        } else if (to != address(this) || bytes4(data) != this.configure.selector || target == address(0)) {
            return false;
        }
        Escape memory e = escapes[msg.sender];
        if (e.newPolicy != target || e.queuedAt <= _floor(msg.sender, s) || block.timestamp < e.readyAt || block.timestamp > e.readyAt + WINDOW) return false;
        emit EscapeUsed(msg.sender, target);
        return true; // configure() or leaving then resets the state, which voids every other escape
    }

    /// @dev proof = signers(1) validUntil(6) signatures. signers = 0: paper key. Otherwise a bitmap of approvers.
    function _verify(address safe, address policy, uint256 gen, Action action, bytes32 subject, bytes calldata proof, bool quorum)
        internal
        view
        returns (bool paper, uint256 validUntil)
    {
        if (proof.length < 7) revert BadSignature();
        uint256 signers = uint8(proof[0]);
        validUntil = uint48(bytes6(proof[1:7]));
        if (block.timestamp > validUntil) revert Expired();
        bytes32 m = _digest(safe, policy, gen, action, subject, validUntil);
        proof = proof[7:];
        uint256 threshold;
        bytes32 paperKey;
        assembly {
            extcodecopy(policy, 0, 21, 34) // threshold(1) count(1) paperKey(32), skipping STOP and the Safe
            threshold := byte(0, mload(0))
            paperKey := mload(2)
        }
        if (signers == 0) {
            if (!_slhDsa(paperKey, proof, m)) revert BadSignature();
            return (true, validUntil);
        }
        if (_approvers(policy, signers, proof, m) < (quorum ? threshold : 1)) revert BadSignature();
    }

    /// @dev Number of valid signatures; every bit set in `signers` must come with one, and no bytes may be left over.
    function _approvers(address policy, uint256 signers, bytes calldata sigs, bytes32 m) internal view returns (uint256 n) {
        for (uint256 i; signers >> i != 0; ++i) {
            if (signers >> i & 1 == 0) continue;
            uint256 at = 1 + HEAD + i * ENTRY;
            address okx;
            assembly {
                mstore(0, 0)
                extcodecopy(policy, 12, at, 20)
                okx := mload(0)
            }
            bytes32 d = m;
            if (okx != address(0)) {
                // OKX accounts sign their own typed message: validUntil(6) walletImpl(20) signature
                if (sigs.length < 26) revert BadSignature();
                uint48 until = uint48(bytes6(sigs[:6]));
                if (until != 0 && block.timestamp > until) revert Expired();
                bytes32 domain = keccak256(
                    abi.encode(OKX_DOMAIN_TYPEHASH, keccak256("XLayerPQCWallet"), keccak256("1.0.0"), block.chainid, okx)
                );
                d = keccak256(abi.encode(OKX_MESSAGE_TYPEHASH, m, until, address(bytes20(sigs[6:26]))));
                d = keccak256(abi.encodePacked(hex"1901", domain, d));
                sigs = sigs[26:];
            }
            if (sigs.length < ML_SIG || !_mlDsa(policy, at + 20, sigs[:ML_SIG], d)) revert BadSignature();
            sigs = sigs[ML_SIG:];
            ++n;
        }
        if (sigs.length != 0) revert BadSignature();
    }

    /// @dev pk || sig || msg, straight from the policy's code into the precompile. Only an exact 32-byte 1 passes.
    /// A key index beyond the policy reads zero bytes past the code: an all-zero key is not a key anyone enrolled, so
    /// it is refused here as well.
    function _mlDsa(address policy, uint256 at, bytes calldata sig, bytes32 m) internal view returns (bool ok) {
        assembly {
            if iszero(gt(add(at, ML_PK), extcodesize(policy))) {
                let p := mload(0x40)
                extcodecopy(policy, p, at, ML_PK)
                calldatacopy(add(p, ML_PK), sig.offset, ML_SIG)
                mstore(add(p, add(ML_PK, ML_SIG)), m)
                mstore(0, 0)
                ok := staticcall(gas(), ML_DSA, p, add(add(ML_PK, ML_SIG), 32), 0, 32)
                ok := and(ok, and(eq(returndatasize(), 32), eq(mload(0), 1)))
            }
        }
    }

    function _slhDsa(bytes32 pk, bytes calldata sig, bytes32 m) internal view returns (bool ok) {
        if (sig.length != SLH_SIG) return false;
        assembly {
            let p := mload(0x40)
            mstore(p, pk)
            mstore(add(p, 32), m)
            calldatacopy(add(p, 64), sig.offset, SLH_SIG)
            mstore(0, 0)
            ok := staticcall(gas(), SLH_DSA, p, add(SLH_SIG, 64), 0, 32)
            ok := and(ok, and(eq(returndatasize(), 32), eq(mload(0), 1)))
        }
    }

    /// @dev ERC-1271 has one bytes argument, so the proof follows the owner signatures, which the Safe reads by position.
    /// tail = proof || length(2) || "CSv2"
    function _tail(bytes calldata s) internal pure returns (bool has, bytes calldata proof) {
        proof = s[:0];
        if (s.length < 6 || bytes4(s[s.length - 4:]) != MAGIC) return (false, proof);
        uint256 end = s.length - 6;
        uint256 len = uint16(bytes2(s[end:end + 2]));
        if (len > end) return (false, proof);
        return (true, s[end - len:end]);
    }

    function _ownersSigned(address safe, bytes memory preimage, bytes calldata signatures) internal view returns (bool ok) {
        (ok,) = safe.staticcall(abi.encodeCall(ISafe.checkSignatures, (keccak256(preimage), preimage, signatures)));
    }

    /// @dev Same value as Safe.getTransactionHash, built from our own calldata: words 1..9 are already in EIP-712 order.
    function _safeTxHash(bytes calldata data) internal view returns (bytes32 h) {
        uint256 n = ISafe(msg.sender).nonce() - 1; // already increased when the guard runs
        bytes32 domain = _domain(msg.sender);
        assembly {
            let p := mload(0x40)
            calldatacopy(p, data.offset, data.length)
            let dataHash := keccak256(p, data.length)
            mstore(p, SAFE_TX_TYPEHASH)
            calldatacopy(add(p, 32), 4, 288)
            mstore(add(p, 96), dataHash)
            mstore(add(p, 320), n)
            let inner := keccak256(p, 352)
            mstore(p, shl(240, 0x1901))
            mstore(add(p, 2), domain)
            mstore(add(p, 34), inner)
            h := keccak256(p, 66)
        }
    }

    function _domain(address verifyingContract) internal view returns (bytes32) {
        return keccak256(abi.encode(DOMAIN_TYPEHASH, block.chainid, verifyingContract));
    }

    /// @dev Handler in place, genuine Safe code, and no module able to act.
    function _assertShape(address safe) internal view {
        if (_slot(safe, HANDLER_SLOT) != HANDLER) revert WrongHandler();
        bytes32 c = ISafe(safe).masterCopy().codehash;
        if (
            c == 0x180193227186ccb85316c94db1f0d156ed932b14712cfaac78901899178572dc // L2_150
                || c == 0xdda019cbd7c867a533a2a86e5c53434fdc50b13122b5a5ddb4a8df61b31c20f2 // S_150
        ) {
            if (_slot(safe, MODULE_GUARD_SLOT) != address(this)) revert ModulesPossible();
        } else if (
            c == 0x21842597390c4c6e3c1239e434a682b054bd9548eee5e9b1d6a4482731023c0f // L2_130
                || c == 0xbba688fbdb21ad2bb58bc320638b43d94e7d100f6f3ebaab0a4e4de6304b1c2e // S_130
                || c == 0xb1f926978a0f44a2c0ec8fe822418ae969bd8c3f18d61e5103100339894f81ff // L2_141
                || c == 0x1fe2df852ba3299d6534ef416eefa406e56ced995bca886ab7a553e6d0c5e1c4 // S_141
        ) {
            (address[] memory modules,) = ISafe(safe).getModulesPaginated(address(1), 1);
            if (modules.length != 0) revert ModulesPossible();
        } else {
            revert UnknownSafe();
        }
    }

    function _slot(address safe, uint256 slot) internal view returns (address) {
        return address(uint160(uint256(bytes32(ISafe(safe).getStorageAt(slot, 1)))));
    }

    /// @dev PUSH2 len DUP1 PUSH1 10 RETURNDATASIZE CODECOPY RETURNDATASIZE RETURN, then a STOP byte so the data never runs
    function _prefix(uint256 len) internal pure returns (bytes11) {
        return bytes11(uint88(0x610000_80_600a_3d_39_3d_f3_00 | len << 64));
    }

    function _create2Address(bytes32 initHash) internal view returns (address) {
        return address(uint160(uint256(keccak256(abi.encodePacked(hex"ff", address(this), bytes32(0), initHash)))));
    }

    /// @dev No registry needed: only `enroll` can have created code at the address its own content hashes to.
    function _isPolicyOf(address policy, address safe) internal view returns (bool) {
        bytes memory code = policy.code;
        if (code.length < HEAD + 1) return false;
        bytes32 first;
        assembly {
            first := mload(add(code, 33))
        }
        if (address(bytes20(first)) != safe) return false;
        bytes32 initHash;
        uint256 len = code.length;
        bytes11 pre = _prefix(len);
        assembly {
            // put the 10-byte init prefix right before the code, over the end of the length word
            mstore(add(code, 0), or(shl(80, shr(80, mload(code))), shr(176, pre)))
            initHash := keccak256(add(code, 22), add(len, 10))
        }
        return policy == _create2Address(initHash);
    }
}

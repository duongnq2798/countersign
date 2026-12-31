// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface ISafe {
    function nonce() external view returns (uint256);
    function isOwner(address owner) external view returns (bool);
    function getStorageAt(uint256 offset, uint256 length) external view returns (bytes memory);
    function getModulesPaginated(address start, uint256 pageSize)
        external
        view
        returns (address[] memory array, address next);
    function getTransactionHash(
        address to,
        uint256 value,
        bytes calldata data,
        uint8 operation,
        uint256 safeTxGas,
        uint256 baseGas,
        uint256 gasPrice,
        address gasToken,
        address refundReceiver,
        uint256 nonce
    ) external view returns (bytes32);
}

interface IOkxFactory {
    struct InitialOwner {
        bytes32 keyHash;
        address validator;
    }

    function getAddress(InitialOwner[] calldata owners, uint256 salt) external view returns (address);
}

/// @title CountersignHandler
/// @notice Fallback handler for protected Safes. It receives NFTs and refuses every off-chain (ERC-1271) signature.
/// @dev Why it exists: a transaction guard never sees ERC-1271 signatures. With Safe's default handler, ordinary owner
/// keys alone can sign an EIP-3009/permit message and move tokens such as USDT0 around any guard.
/// It MUST stay separate from Countersign: a Safe forwards unknown calls from anyone to its handler with
/// msg.sender == Safe, so a handler that also held `configure` would let strangers replace the keys.
contract CountersignHandler {
    function isValidSignature(bytes32, bytes calldata) external pure returns (bytes4) {
        return 0xffffffff;
    }

    function isValidSignature(bytes calldata, bytes calldata) external pure returns (bytes4) {
        return 0xffffffff;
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

/// @title Countersign
/// @notice Transaction guard that adds a post-quantum approval to an existing Safe. Owners sign as before, but a
/// transaction runs only after an ML-DSA-65, SLH-DSA-SHA2-128s or OKX PQ-account approval of that exact transaction.
/// @dev No owner, no upgrade, no pause. UNAUDITED: use small amounts only.
/// Limits, by design:
/// - Token allowances granted before setup, and an approver who approves a bad transaction, are not covered.
/// - A Safe that was tampered with before setup (hidden module, replaced singleton) cannot be detected on-chain.
/// - Lost PQ keys are recoverable after 7 days with owner keys. But if someone hostile holds a PQ key and the team has
///   none left, that person can cancel every escape and freeze the Safe. The contract cannot tell this apart from an
///   honest approver stopping a thief who holds all owner keys, so cancelling is not limited.
/// - Always run setGuard and configure in the same batch. Turning on only the guard for a Safe whose keys were set
///   earlier could revive an escape planted by someone who already held the owner keys.
/// - If X Layer ever disabled both PQ precompiles, nobody could cancel and owner keys alone would win after 7 days.
contract Countersign {
    enum Key {
        MlDsa,
        SlhDsa,
        OkxAccount
    }

    enum Status {
        None,
        Approved,
        Revoked
    }

    struct Config {
        address mlKey; // contract whose code holds the 1952-byte ML-DSA-65 public key
        bytes32 slhKey; // SLH-DSA-SHA2-128s public key (offline backup)
        address okxAccount; // optional OKX post-quantum account, zero if unused
        bytes32 okxKeyHash; // keccak256 of that account's ML-DSA-65 public key, pinned here
    }

    /// @dev `account` must be what OKX's factory creates for one ML-DSA key. Leave everything zero/empty if unused.
    struct OkxProof {
        address account;
        bytes32 keyHash;
        uint256 salt;
        bytes signature; // signature of the ENROLL digest, see `_okx`
    }

    address internal constant ML_DSA = 0x786C617965720000000000000000000000000100;
    address internal constant SLH_DSA = 0x786C617965720000000000000000000000000101;
    IOkxFactory internal constant OKX_FACTORY = IOkxFactory(0x44bCF038Bd03138dF5BF3C04A668eb750493753e);
    address internal constant OKX_ML_DSA_VALIDATOR = 0xB3d185adc428f5D00A7f9DC093C57e824567D750;
    uint256 internal constant ML_PK = 1952;
    uint256 internal constant ML_SIG = 3309;
    uint256 internal constant SLH_SIG = 7856;

    /// @dev keccak256("guard_manager.guard.address") and keccak256("fallback_manager.handler.address")
    uint256 internal constant GUARD_SLOT = 0x4a204f620c8c5ccdca3fd54d003badd85ba500436a431f0cbda4f558c93c34c8;
    uint256 internal constant HANDLER_SLOT = 0x6c9a6c4a39284e37ed1cf53d337577d14212a4870fb976a4366c693b939918d5;

    bytes32 internal constant OKX_DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 internal constant OKX_MESSAGE_TYPEHASH =
        keccak256("SmartWalletMessage(bytes32 hash,uint48 validUntil,address walletImpl)");

    bytes32 internal constant ENROLL = keccak256("ENROLL");
    bytes32 internal constant APPROVE = keccak256("APPROVE");
    bytes32 internal constant REVOKE = keccak256("REVOKE");
    bytes32 internal constant CANCEL_ESCAPES = keccak256("CANCEL_ESCAPES");

    /// @notice An escape must wait this long, so the holder of a PQ key can see it and cancel.
    uint256 public constant ESCAPE_DELAY = 7 days;
    /// @notice After the delay an escape can be used for this long, then it expires.
    uint256 public constant ESCAPE_WINDOW = 7 days;

    address public immutable HANDLER;

    mapping(bytes32 configId => Config) public configs;
    mapping(address safe => bytes32 configId) public activeConfig;
    mapping(bytes32 configId => mapping(bytes32 safeTxHash => Status)) public status;
    mapping(address safe => uint256) public escapeNonce;
    mapping(bytes32 escapeKey => uint256 readyAt) public escapeReadyAt;

    event Enrolled(address indexed safe, bytes32 indexed configId, bytes32 mlKeyHash, bytes32 slhKey, address okxAccount);
    event Configured(address indexed safe, bytes32 indexed configId);
    event Approved(address indexed safe, bytes32 indexed safeTxHash, Key key);
    event Revoked(address indexed safe, bytes32 indexed safeTxHash);
    event EscapeQueued(address indexed safe, address indexed owner, address to, bytes data, uint256 readyAt);
    event EscapesCancelled(address indexed safe, uint256 newNonce);
    event EscapeUsed(address indexed safe, address to, bytes data);
    event Left(address indexed safe);

    error BadKeyLength();
    error BadSignature();
    error NotOkxAccount();
    error NotEnrolled();
    error NotConfigured();
    error GuardNotEnabled();
    error ModulesEnabled();
    error WrongHandler();
    error AlreadyDecided();
    error NotOwner();
    error EscapeNotAllowed();
    error AlreadyQueued();
    error PostQuantumApprovalRequired();

    constructor(address handler) {
        require(handler.code.length != 0);
        HANDLER = handler;
    }

    // ---------------------------------------------------------------- setup

    /// @notice Store keys for a Safe. Every key must sign, so a mistyped or lost key cannot be installed. An OKX account
    /// must come from OKX's factory with a single ML-DSA owner; an ordinary wallet here would defeat the protection.
    /// @dev Anyone may submit. It has no effect until the Safe itself calls `configure`.
    function enroll(
        address safe,
        bytes calldata mlPublicKey,
        bytes32 slhKey,
        bytes calldata mlProof,
        bytes calldata slhProof,
        OkxProof calldata okx
    ) external returns (bytes32 id) {
        if (mlPublicKey.length != ML_PK) revert BadKeyLength();
        bytes32 mlKeyHash = keccak256(mlPublicKey);
        id = configId(safe, mlKeyHash, slhKey, okx.account);
        if (configs[id].mlKey != address(0)) return id;

        bytes32 m = digest(safe, id, ENROLL, 0);
        if (!_mlDsa(mlPublicKey, mlProof, m) || !_slhDsa(slhKey, slhProof, m)) revert BadSignature();

        if (okx.account != address(0)) {
            IOkxFactory.InitialOwner[] memory owners = new IOkxFactory.InitialOwner[](1);
            owners[0] = IOkxFactory.InitialOwner(okx.keyHash, OKX_ML_DSA_VALIDATOR);
            if (OKX_FACTORY.getAddress(owners, okx.salt) != okx.account) revert NotOkxAccount();
            if (!_okx(okx.account, okx.keyHash, okx.signature, m)) revert BadSignature();
        }

        configs[id] = Config(_store(mlPublicKey), slhKey, okx.account, okx.keyHash);
        emit Enrolled(safe, id, mlKeyHash, slhKey, okx.account);
    }

    /// @notice Called by the Safe to choose its enrolled keys, in the same batch as setGuard and after it. Changing keys
    /// later needs PQ approval. Each call voids every queued escape.
    function configure(bytes32 mlKeyHash, bytes32 slhKey, address okxAccount) external {
        bytes32 id = configId(msg.sender, mlKeyHash, slhKey, okxAccount);
        if (configs[id].mlKey == address(0)) revert NotEnrolled();
        if (_slotAddress(msg.sender, GUARD_SLOT) != address(this)) revert GuardNotEnabled();
        if (_hasModules(msg.sender)) revert ModulesEnabled();
        if (_slotAddress(msg.sender, HANDLER_SLOT) != HANDLER) revert WrongHandler();
        activeConfig[msg.sender] = id;
        ++escapeNonce[msg.sender];
        emit Configured(msg.sender, id);
    }

    // ------------------------------------------------------------- approvals

    /// @notice Record a post-quantum approval of one exact Safe transaction. Anyone may submit it.
    function approve(address safe, bytes32 safeTxHash, Key key, bytes calldata signature) external {
        bytes32 id = _active(safe);
        if (status[id][safeTxHash] != Status.None) revert AlreadyDecided();
        if (!_verify(id, key, digest(safe, id, APPROVE, safeTxHash), signature)) revert BadSignature();
        status[id][safeTxHash] = Status.Approved;
        emit Approved(safe, safeTxHash, key);
    }

    /// @notice Permanently refuse a transaction, whether or not it was approved before.
    function revoke(address safe, bytes32 safeTxHash, Key key, bytes calldata signature) external {
        bytes32 id = _active(safe);
        if (!_verify(id, key, digest(safe, id, REVOKE, safeTxHash), signature)) revert BadSignature();
        status[id][safeTxHash] = Status.Revoked;
        emit Revoked(safe, safeTxHash);
    }

    // ---------------------------------------------------------------- escape

    /// @notice For lost PQ keys. An owner announces guard removal or a key change; the Safe can run it after 7 days
    /// with its normal threshold. Nothing else can use this route. New keys must be enrolled first.
    function queueEscape(address safe, address to, bytes calldata data) external {
        if (!ISafe(safe).isOwner(msg.sender)) revert NotOwner();
        if (!_isEscape(safe, to, data)) revert EscapeNotAllowed();
        bytes32 id = _active(safe);
        // The notice period must run while the guard is on, otherwise it could be served before protection starts.
        if (_slotAddress(safe, GUARD_SLOT) != address(this)) revert GuardNotEnabled();
        if (to == address(this)) {
            (bytes32 mlKeyHash, bytes32 slhKey, address okxAccount) = abi.decode(data[4:], (bytes32, bytes32, address));
            if (configs[configId(safe, mlKeyHash, slhKey, okxAccount)].mlKey == address(0)) revert NotEnrolled();
        }
        bytes32 k = _escapeKey(safe, id, to, data);
        uint256 ready = escapeReadyAt[k];
        if (ready != 0 && block.timestamp <= ready + ESCAPE_WINDOW) revert AlreadyQueued();
        ready = block.timestamp + ESCAPE_DELAY;
        escapeReadyAt[k] = ready;
        emit EscapeQueued(safe, msg.sender, to, data, ready);
    }

    /// @notice Cancel every pending escape of a Safe. Needs any one of its PQ keys.
    function cancelEscapes(address safe, Key key, bytes calldata signature) external {
        bytes32 id = _active(safe);
        bytes32 m = digest(safe, id, CANCEL_ESCAPES, bytes32(escapeNonce[safe]));
        if (!_verify(id, key, m, signature)) revert BadSignature();
        emit EscapesCancelled(safe, ++escapeNonce[safe]);
    }

    // ----------------------------------------------------------------- guard

    function checkTransaction(
        address to,
        uint256 value,
        bytes calldata data,
        uint8 operation,
        uint256 safeTxGas,
        uint256 baseGas,
        uint256 gasPrice,
        address gasToken,
        address payable refundReceiver,
        bytes calldata,
        address
    ) external {
        bytes32 id = activeConfig[msg.sender];
        // A guard enabled before `configure` must not freeze the Safe. `isProtected` reports this as unprotected.
        if (id == 0) return;

        // The Safe has already increased its nonce when it calls the guard.
        bytes32 h = ISafe(msg.sender).getTransactionHash(
            to,
            value,
            data,
            operation,
            safeTxGas,
            baseGas,
            gasPrice,
            gasToken,
            refundReceiver,
            ISafe(msg.sender).nonce() - 1
        );
        Status s = status[id][h];
        if (s == Status.Approved) return;

        // Gas refunds are refused here because they can carry the Safe's funds out. safeTxGas must be zero because the
        // Safe then reverts as a whole when the inner call fails, so a failed escape is not used up.
        if (
            s == Status.None && value == 0 && operation == 0 && safeTxGas == 0 && gasPrice == 0
                && _isEscape(msg.sender, to, data)
        ) {
            uint256 ready = escapeReadyAt[_escapeKey(msg.sender, id, to, data)];
            if (ready != 0 && block.timestamp >= ready && block.timestamp <= ready + ESCAPE_WINDOW) {
                ++escapeNonce[msg.sender];
                emit EscapeUsed(msg.sender, to, data);
                return;
            }
        }
        revert PostQuantumApprovalRequired();
    }

    /// @dev The Safe still calls this for the transaction that removes the guard. Forgetting the keys then means turning
    /// the guard on again later cannot revive lost keys or an old escape; the team configures afresh.
    function checkAfterExecution(bytes32, bool) external {
        if (activeConfig[msg.sender] != 0 && _slotAddress(msg.sender, GUARD_SLOT) != address(this)) {
            delete activeConfig[msg.sender];
            ++escapeNonce[msg.sender];
            emit Left(msg.sender);
        }
    }

    function supportsInterface(bytes4 id) external pure returns (bool) {
        return id == 0xe6d7a83a || id == 0x01ffc9a7;
    }

    // ----------------------------------------------------------------- views

    /// @notice True only if this guard is on, keys are set, no module is listed and the safe handler is in place.
    /// @dev Assumes the Safe was not tampered with before setup; see the limits above.
    function isProtected(address safe) external view returns (bool) {
        return activeConfig[safe] != 0 && _slotAddress(safe, GUARD_SLOT) == address(this)
            && _slotAddress(safe, HANDLER_SLOT) == HANDLER && !_hasModules(safe);
    }

    function configId(address safe, bytes32 mlKeyHash, bytes32 slhKey, address okxAccount)
        public
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(safe, mlKeyHash, slhKey, okxAccount));
    }

    /// @notice The 32-byte message a post-quantum key signs.
    function digest(address safe, bytes32 id, bytes32 action, bytes32 value) public view returns (bytes32) {
        return keccak256(abi.encode("Countersign/v1", block.chainid, address(this), safe, id, action, value));
    }

    // -------------------------------------------------------------- internals

    function _active(address safe) internal view returns (bytes32 id) {
        id = activeConfig[safe];
        if (id == 0) revert NotConfigured();
    }

    function _verify(bytes32 id, Key key, bytes32 m, bytes calldata sig) internal view returns (bool) {
        Config storage c = configs[id];
        if (key == Key.MlDsa) return _mlDsa(_load(c.mlKey), sig, m);
        if (key == Key.SlhDsa) return _slhDsa(c.slhKey, sig, m);
        return _okx(c.okxAccount, c.okxKeyHash, sig, m);
    }

    /// @dev Checks a signature made by an OKX post-quantum account, without asking the account: its owners and code can
    /// change, so its own answer is not proof of a post-quantum key. The ML-DSA key is pinned at enrolment instead.
    /// Layout: keyHash(32) || validUntil(6) || pk(1952) || sig(3309) || walletImpl(20). The first four parts are OKX's
    /// format. walletImpl only completes OKX's typed message; `m` already binds the action, so any value is safe.
    function _okx(address account, bytes32 keyHash, bytes calldata sig, bytes32 m) internal view returns (bool) {
        if (account == address(0) || sig.length != 38 + ML_PK + ML_SIG + 20) return false;
        bytes calldata pk = sig[38:38 + ML_PK];
        if (bytes32(sig[:32]) != keyHash || keccak256(pk) != keyHash) return false;
        uint48 validUntil = uint48(bytes6(sig[32:38]));
        if (validUntil != 0 && block.timestamp > validUntil) return false;
        address walletImpl = address(bytes20(sig[38 + ML_PK + ML_SIG:]));
        bytes32 domain = keccak256(
            abi.encode(OKX_DOMAIN_TYPEHASH, keccak256("XLayerPQCWallet"), keccak256("1.0.0"), block.chainid, account)
        );
        bytes32 message = keccak256(abi.encode(OKX_MESSAGE_TYPEHASH, m, validUntil, walletImpl));
        return _mlDsa(pk, sig[38 + ML_PK:38 + ML_PK + ML_SIG], keccak256(abi.encodePacked(hex"1901", domain, message)));
    }

    /// @dev Input order: pk || sig || msg
    function _mlDsa(bytes memory pk, bytes calldata sig, bytes32 m) internal view returns (bool) {
        if (sig.length != ML_SIG) return false;
        return _isOne(ML_DSA, abi.encodePacked(pk, sig, m));
    }

    /// @dev Input order: pk || msg || sig
    function _slhDsa(bytes32 pk, bytes calldata sig, bytes32 m) internal view returns (bool) {
        if (sig.length != SLH_SIG) return false;
        return _isOne(SLH_DSA, abi.encodePacked(pk, m, sig));
    }

    /// @dev The precompiles return 0 for a bad signature and empty data if inactive. Only an exact 1 passes.
    function _isOne(address precompile, bytes memory input) internal view returns (bool) {
        (bool ok, bytes memory r) = precompile.staticcall(input);
        return ok && r.length == 32 && uint256(bytes32(r)) == 1;
    }

    function _isEscape(address safe, address to, bytes calldata data) internal view returns (bool) {
        if (to == safe) return keccak256(data) == keccak256(abi.encodeWithSignature("setGuard(address)", address(0)));
        return to == address(this) && data.length == 100 && bytes4(data[:4]) == this.configure.selector;
    }

    function _escapeKey(address safe, bytes32 id, address to, bytes calldata data) internal view returns (bytes32) {
        return keccak256(abi.encode(safe, id, escapeNonce[safe], to, keccak256(data)));
    }

    function _hasModules(address safe) internal view returns (bool) {
        (address[] memory modules,) = ISafe(safe).getModulesPaginated(address(1), 1);
        return modules.length != 0;
    }

    function _slotAddress(address safe, uint256 slot) internal view returns (address) {
        return address(uint160(uint256(bytes32(ISafe(safe).getStorageAt(slot, 1)))));
    }

    /// @dev Stores the key as contract code behind a leading STOP byte, cheaper to read than 61 storage slots.
    function _store(bytes calldata pk) internal returns (address ptr) {
        bytes memory code = abi.encodePacked(hex"6107a180600a3d393df300", pk);
        assembly {
            ptr := create(0, add(code, 32), mload(code))
        }
        require(ptr.code.length == ML_PK + 1);
    }

    function _load(address ptr) internal view returns (bytes memory pk) {
        pk = new bytes(ML_PK);
        assembly {
            extcodecopy(ptr, add(pk, 32), 1, 1952)
        }
    }
}

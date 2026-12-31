// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

struct PackedUserOperation {
    address sender;
    uint256 nonce;
    bytes initCode;
    bytes callData;
    bytes32 accountGasLimits;
    uint256 preVerificationGas;
    bytes32 gasFees;
    bytes paymasterAndData;
    bytes signature;
}

interface ICountersign {
    function state(address safe) external view returns (address policy, uint32, uint32, uint32);
}

/// @title Delivers Countersign calls through EntryPoint 0.7, where X Layer runs whitelisted transactions at zero price
/// @notice An ERC-4337 account with no owner, no funds and no authority. It forwards calldata to Countersign unchanged,
/// where every call that matters proves itself: anyone could make the same call directly, for the normal gas price.
/// @dev Kept out of the core so that the core never depends on EntryPoint or on the whitelist. If the zero price ends,
/// this contract is simply not used. UNAUDITED.
contract CountersignGasless {
    address public immutable CORE;

    error NotExecTransaction();
    error NotCountersigned();

    constructor(address core) {
        CORE = core;
    }

    /// @notice Runs a fully signed Safe transaction, for a Safe that uses Countersign or that turns it on right here.
    /// @dev The Safe and its guard decide as always. The limit only keeps the free route from carrying unrelated traffic.
    function run(address safe, bytes calldata call_) external {
        if (call_.length < 4 || bytes4(call_) != 0x6a761202) revert NotExecTransaction();
        bool on = _on(safe);
        _forward(safe, call_);
        if (!on && !_on(safe)) revert NotCountersigned();
    }

    /// @dev Zero fees only, so a deposit someone makes for this account by mistake cannot be drained through it.
    function validateUserOp(PackedUserOperation calldata op, bytes32, uint256 missingFunds) external pure returns (uint256) {
        return missingFunds == 0 && op.gasFees == 0 && op.paymasterAndData.length == 0 ? 0 : 1;
    }

    /// @dev Everything else goes to Countersign as it is.
    fallback() external {
        _forward(CORE, msg.data);
    }

    function _on(address safe) internal view returns (bool) {
        (address policy,,,) = ICountersign(CORE).state(safe);
        return policy != address(0);
    }

    function _forward(address to, bytes calldata data) internal {
        assembly ("memory-safe") {
            let p := mload(0x40)
            calldatacopy(p, data.offset, data.length)
            if iszero(call(gas(), to, 0, p, data.length, 0, 0)) {
                returndatacopy(p, 0, returndatasize())
                revert(p, returndatasize())
            }
        }
    }
}

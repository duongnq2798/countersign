// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice Simulation only, never deployed. Lets replayed steps each keep the time at which they were sent.
contract Clock {
    uint256 private t;

    fallback() external {
        if (msg.data.length == 32) t = abi.decode(msg.data, (uint256));
        else {
            uint256 x = t;
            assembly ("memory-safe") {
                mstore(0, x)
                return(0, 32)
            }
        }
    }
}

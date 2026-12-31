// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice Simulation only, never deployed. Injected into eth_call so several steps share one state.
contract Driver {
    struct Step {
        address to;
        bytes data;
    }

    struct Result {
        bool ok;
        uint256 gas;
        bytes ret;
    }

    function run(Step[] calldata steps) external returns (Result[] memory results) {
        results = new Result[](steps.length);
        for (uint256 i; i < steps.length; ++i) {
            uint256 g = gasleft();
            (bool ok, bytes memory ret) = steps[i].to.call(steps[i].data);
            results[i] = Result(ok, g - gasleft(), ret);
        }
    }
}

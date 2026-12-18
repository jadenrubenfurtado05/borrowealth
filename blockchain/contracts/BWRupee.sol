// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title BW₹ - test rupee for BorroWealth
 * 1 token = Rs 1 (18 decimals, like any ERC-20). Only the platform can mint,
 * which stands in for UPI / bank deposits in this prototype. It has no real value.
 */
contract BWRupee is ERC20, Ownable {
    constructor() ERC20("BorroWealth Test Rupee", "BWINR") Ownable(msg.sender) {}

    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }
}

// Where X Layer keeps which accounts turned their ordinary key off. Apart from okx.js, so that a page which only reads it does not load the signature code.
import { parseAbi } from 'viem';

export const EOA_POLICY = '0x97cfa1f04861fec1d3093caae908261fbe4e61ae';
export const eoaPolicyAbi = parseAbi(['function isEoaSignDisabled(address) view returns (bool)']);

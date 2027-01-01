// Requests to run a contract that belongs to the Safe: who owns it, who holds its roles, whether it is paused, which code it runs,
// and the supply of a token. Only the request is read here. The contract may be hostile or do something else under the same name,
// so every screen says that it is asked, never that it does.
import { keccak256, parseAbi, toHex, zeroHash } from 'viem';

export const adminAbi = parseAbi([
  'function transferOwnership(address newOwner)', 'function acceptOwnership()', 'function renounceOwnership()',
  'function grantRole(bytes32 role,address account)', 'function revokeRole(bytes32 role,address account)', 'function renounceRole(bytes32 role,address account)',
  'function pause()', 'function unpause()',
  'function upgradeTo(address code)', 'function upgradeToAndCall(address code,bytes data)', 'function changeAdmin(address admin)',
  'function upgrade(address proxy,address code)', 'function upgradeAndCall(address proxy,address code,bytes data)', 'function changeProxyAdmin(address proxy,address admin)',
]);
/** Read only on a contract that answers like a token: elsewhere the number could mean anything, such as one piece of a collection. */
export const supplyAbi = parseAbi(['function mint(address to,uint256 amount)', 'function burn(uint256 amount)', 'function burnFrom(address from,uint256 amount)']);

/** A role is the hash of its name, by custom only. Any other hash is shown as it is. */
const ROLES = new Map([[zeroHash, 'DEFAULT_ADMIN_ROLE'], ...['ADMIN', 'MINTER', 'BURNER', 'PAUSER', 'UPGRADER', 'OPERATOR', 'MANAGER', 'GUARDIAN', 'PROPOSER', 'EXECUTOR', 'CANCELLER', 'TIMELOCK_ADMIN'].map((x) => [keccak256(toHex(`${x}_ROLE`)), `${x}_ROLE`])]);
const signature = Object.fromEntries([...adminAbi, ...supplyAbi].map((f) => [f.name, `${f.name}(${f.inputs.map((i) => i.type).join()})`]));

/** @param d a call decoded with one of the two lists above  @returns the action, or null when it carries a second call nobody has read */
export function adminAction(contract, { functionName: name, args: [a, b, c] = [] }, token) {
  const x = { kind: 'admin', name, signature: signature[name], contract };
  switch (name) {
    case 'transferOwnership': case 'changeAdmin': return { ...x, account: a };
    case 'grantRole': case 'revokeRole': case 'renounceRole': return { ...x, role: a.toLowerCase(), roleName: ROLES.get(a.toLowerCase()) || null, account: b };
    case 'upgradeTo': return { ...x, code: a };
    case 'upgradeToAndCall': return b === '0x' ? { ...x, code: a } : null;
    case 'upgrade': return { ...x, proxy: a, code: b };
    case 'upgradeAndCall': return c === '0x' ? { ...x, proxy: a, code: b } : null;
    case 'changeProxyAdmin': return { ...x, proxy: a, account: b };
    case 'mint': case 'burnFrom': return { ...x, account: a, amount: b, token };
    case 'burn': return { ...x, amount: a, token };
    default: return x;
  }
}
/** Every address in such a request that must itself be a contract. */
export const contractsIn = (a) => [a.contract, a.proxy, a.code].filter(Boolean);

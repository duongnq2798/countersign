// Shared by the version 2 suites: compile, talk to X Layer with eth_call only, make keys. Sends nothing.
import fs from 'node:fs'; import {createRequire} from 'node:module';
const NM=new URL('../../node_modules/',import.meta.url).href;
export const V=await import(NM+'viem/_esm/index.js'); export const {privateKeyToAccount}=await import(NM+'viem/_esm/accounts/index.js');
const {ml_dsa65}=await import(NM+'@noble/post-quantum/ml-dsa.js'); const {slh_dsa_sha2_128s:slh}=await import(NM+'@noble/post-quantum/slh-dsa.js');
const solc=createRequire(NM+'x.js')('solc');
export async function rpc(method,params){let last;for(let i=0;i<6;i++){try{const d=await fetch('https://rpc.xlayer.tech',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(25000)}).then(r=>r.json());if('result' in d)return d.result;last=d.error;if(!/rate|limit|busy/i.test(last.message))break}catch(e){last=e}await new Promise(r=>setTimeout(r,600*(i+1)))}throw new Error(method+': '+JSON.stringify(last?.message||last).slice(0,400))}
const CLOCK='0x00000000000000000000000000000000000c10c4';
export const TEST=`pragma solidity 0.8.28;
contract Driver { struct S { address to; bytes data; } struct R { bool ok; uint256 gas; bytes ret; } receive() external payable {}
 function run(S[] calldata s) external returns (R[] memory r) { r = new R[](s.length); for (uint i; i < s.length; i++) { uint g = gasleft(); (bool ok, bytes memory o) = s[i].to.call(s[i].data); r[i] = R(ok, g - gasleft(), o); } } }
contract Clock { uint256 t; fallback() external { if (msg.data.length == 32) t = abi.decode(msg.data,(uint256)); else { uint x=t; assembly{mstore(0,x) return(0,32)} } } }
contract Rogue { address constant LOG=address(1);
 function plant(address m) external { assembly { mstore(0,m) mstore(32,1) sstore(keccak256(0,64),1) } }
 function setSlot(uint256 k, uint256 v) external { assembly { sstore(k,v) } }
 function go(address safe, address to) external { (bool ok,) = safe.call(abi.encodeWithSignature("execTransactionFromModule(address,uint256,bytes,uint8)", to, 1, "", 0)); require(ok,"module refused"); }
 function masterCopy() external pure returns(address){return address(9);} fallback() external payable {} }
interface ICore{function configure(address) external;}
contract FakeSafe { address immutable S; constructor(address s){S=s;} function masterCopy() external view returns(address){return S;} function getStorageAt(uint,uint) external view returns(bytes memory){return abi.encode(msg.sender);} function go(address c,address p) external { ICore(c).configure(p);} }`;
export function compile(src,clock){ if(clock) src=src.replaceAll('block.timestamp','_now()').replace('// --------------------------------------------------------------- internals',`function _now() internal view returns (uint256 t) { address c=${V.getAddress(CLOCK)}; assembly { mstore(0,0) pop(staticcall(gas(), c, 0, 0, 0, 32)) t := mload(0) } }`);
 const o=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources:{c:{content:src},t:{content:TEST}},settings:{evmVersion:'cancun',viaIR:true,optimizer:{enabled:true,runs:200},outputSelection:{'*':{'*':['abi','evm.bytecode.object','evm.deployedBytecode.object','evm.deployedBytecode.immutableReferences','storageLayout']}}}})));
 const e=(o.errors||[]).filter(e=>e.severity==='error'); if(e.length){console.error(e.map(x=>x.formattedMessage).join('\n'));process.exit(1)} return o.contracts}
export const src=fs.readFileSync(process.env.CS_SRC||new URL('../../contracts/v2/Countersign.sol',import.meta.url),'utf8');
export const hex=V.toHex,k=V.keccak256,rnd=n=>crypto.getRandomValues(new Uint8Array(n)),Z=V.zeroAddress;
export const enc=(t,v)=>V.encodeAbiParameters(t.map(type=>({type})),v);
export const mlKey=()=>{const q=ml_dsa65.keygen(rnd(32)),pk=hex(q.publicKey);return{pk,hash:k(pk),okx:Z,sign:m=>hex(ml_dsa65.sign(V.hexToBytes(m),q.secretKey))}};
export const okxKey=(account)=>{const q=mlKey();return{...q,okx:account,sign:(m,until=0)=>{const impl='0x43a76c37d4f3fec4103d501d35debaca011dd3b5';const d=V.hashTypedData({domain:{name:'XLayerPQCWallet',version:'1.0.0',chainId:196,verifyingContract:account},primaryType:'SmartWalletMessage',types:{SmartWalletMessage:[{type:'bytes32',name:'hash'},{type:'uint48',name:'validUntil'},{type:'address',name:'walletImpl'}]},message:{hash:m,validUntil:until,walletImpl:impl}});return V.concat([V.pad(hex(until),{size:6}),impl,q.sign(d)])}}};
export const slhKey=()=>{const q=slh.keygen(rnd(48));return{pk:hex(q.publicKey),paper:true,sign:m=>hex(slh.sign(V.hexToBytes(m),q.secretKey))}};
export const ADDR={DRV:'0xd0000000000000000000000000000000000000aa',G:'0x00000000000000000000000000000000c0de5160',ROGUE:'0x00000000000000000000000000000000c0de0bad',CLOCK,PF141:'0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67',PF130:'0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2',PF150:'0x14F2982D601c9458F93bd70B218933A6f8165e7b',MS:'0x9641d764fc13c8B624c04430C7356C1C7C8102e2',DH:'0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99',MIG:'0x6439e7ABD8Bb915A5263094784C5CF561c4172AC',USDT0:'0x779Ded0c9e1022225f8E0630b35a9b54bE713736'};
export const SING={'1.3.0':'0x3E5c63644E683549055b9Be8653de26E0B4CD36E','1.4.1':'0x29fcB43b46531BcA003ddC8FCB67FFE91900C762','1.5.0':'0xEdd160fEBBD92E350D4D398fb636302fccd67C7e'};
export const ABI=V.parseAbi(['function setup(address[],uint256,address,bytes,address,address,uint256,address)','function createProxyWithNonce(address,bytes,uint256) returns(address)','function execTransaction(address,uint256,bytes,uint8,uint256,uint256,uint256,address,address,bytes) returns(bool)','function setGuard(address)','function setModuleGuard(address)','function setFallbackHandler(address)','function enableModule(address)','function multiSend(bytes)','function migrateL2Singleton()','function plant(address)','function setSlot(uint256,uint256)','function go(address,address)','function transfer(address,uint256) returns(bool)','function balanceOf(address) view returns(uint256)','function transferWithAuthorization(address,address,uint256,uint256,uint256,bytes32,bytes)','function isValidSignature(bytes32,bytes) view returns(bytes4)','function DOMAIN_SEPARATOR() view returns(bytes32)','function nonce() view returns(uint256)']);
export const f=(functionName,args=[])=>V.encodeFunctionData({abi:ABI,functionName,args});
export const TYPES={SafeTx:[['address','to'],['uint256','value'],['bytes','data'],['uint8','operation'],['uint256','safeTxGas'],['uint256','baseGas'],['uint256','gasPrice'],['address','gasToken'],['address','refundReceiver'],['uint256','nonce']].map(([type,name])=>({type,name}))};
export const FOREVER=2**48-1;

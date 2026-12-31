// The zero-price route: EntryPoint 0.7 -> CountersignGasless -> Countersign -> Safe. Simulation against live contracts.
import fs from 'node:fs';import {createRequire} from 'node:module';import * as L from './lib.mjs';import {kit} from './kit.mjs';
const {V,f,Z,hex,rpc}=L,K=await kit('1.4.1'),{S,G,g}=K,EP='0x0000000071727De22E5E9d8BAf0edAc6f37da032',GATE='0x19787404b0c70021b4752028f7e3a92313885B27',ACC='0x00000000000000000000000000000000c0de4337';
const solc=createRequire(import.meta.url)('solc');const src=fs.readFileSync(new URL('../../contracts/v2/CountersignGasless.sol',import.meta.url),'utf8');
const out=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources:{a:{content:src}},settings:{evmVersion:'cancun',viaIR:true,optimizer:{enabled:true,runs:200},outputSelection:{'*':{'*':['evm.deployedBytecode']}}}}))).contracts.a.CountersignGasless.evm.deployedBytecode;
let c=out.object;for(const r of Object.values(out.immutableReferences).flat())c=c.slice(0,r.start*2)+V.pad(G).slice(2)+c.slice((r.start+r.length)*2);
const abi=V.parseAbi(['struct Op {address sender;uint256 nonce;bytes initCode;bytes callData;bytes32 accountGasLimits;uint256 preVerificationGas;bytes32 gasFees;bytes paymasterAndData;bytes signature;}','function handleOps(Op[] ops,address b)','function getGaslessAllowance(address,bytes) view returns(bool,uint64)','function balanceOf(address) view returns(uint256)']);
let key=1n;const op=(callData,o={})=>V.encodeFunctionData({abi,functionName:'handleOps',args:[[{sender:ACC,nonce:key++<<64n,initCode:'0x',callData,accountGasLimits:V.concat([hex(100000n,{size:16}),hex(3000000n,{size:16})]),preVerificationGas:0n,gasFees:V.pad('0x0'),paymasterAndData:'0x',signature:'0x',...o}],'0x1111111111111111111111111111111111111111']});
const a=L.mlKey(),evil=L.mlKey(),paper=L.slhKey(),P=K.policy(1,[a],paper),SHOP='0x0000000000000000000000000000000000005405',pay={to:SHOP,v:7n};
const nonce=n=>['ok','Safe nonce is '+n,S,f('nonce'),r=>BigInt(r)===BigInt(n)],good=(await K.pq(pay,1n,P,a)).data,now=BigInt((await rpc('eth_getBlockByNumber',['latest',false])).timestamp);
const h1=K.hash(pay,1n),run=(s,c)=>V.encodeFunctionData({abi:V.parseAbi(['function run(address,bytes)']),args:[s,c]});
const budget={to:G,d:g('setPayee',[Z,SHOP,9n,2,50000])};
await K.run('zero-price delivery',[K.at(now),['ok','create',K.PF,K.create],['ok','enroll through the gasless route',EP,op(P.enroll())],['ok','keys are published',G,P.enroll(),r=>BigInt(r)===BigInt(P.addr)],['ok','ATTACK free ride for a Safe that does not turn protection on',EP,op(run(S,await K.exec(pay,0n)))],nonce(0),['ok','ATTACK free ride for any other call',EP,op(run(L.ADDR.USDT0,f('transfer',[SHOP,1n])))],
 ['ok','turn protection on for free',EP,op(run(S,await K.exec(K.install(P),0n)))],nonce(1),
 ['ok','ATTACK thief key: outer call runs, payment does not',EP,op(g('execute',[S,h1,P.proof('Transaction',h1,evil),await K.exec(pay,1n)]))],nonce(1),
 ['*','ATTACK operation that charges a fee',EP,op(good,{gasFees:V.concat([hex(1n,{size:16}),hex(1n,{size:16})])})],nonce(1),
 ['ok','approved payment, 0 OKB',EP,op(good)],nonce(2),['ok','ATTACK the account changes a policy',EP,op(g('configure',[P.addr]))],['ok','budget approved for free',EP,op((await K.pq(budget,2n,P,a)).data)],nonce(3),['ok','budget payment, 0 OKB, no phone',EP,op(run(S,await K.exec(pay,3n)))],nonce(4),['ok','ATTACK theft through run()',EP,op(run(S,await K.exec({to:EP,v:9n},4n)))],nonce(4),['ok','still protected',G,g('level',[S]),r=>BigInt(r)===1n]],{[ACC]:{code:'0x'+c}});
const allow=V.decodeFunctionResult({abi,functionName:'getGaslessAllowance',data:await rpc('eth_call',[{to:GATE,data:V.encodeFunctionData({abi,functionName:'getGaslessAllowance',args:[EP,op(good)]})},'latest'])});
console.log('\nX Layer whitelist for this exact call:',allow.map(String).join(', gas limit '),'| bytes',V.size(op(good)));
console.log(`gasless ${K.stats().join('/')} passed`);process.exit(K.stats()[0]===K.stats()[1]?0:1);

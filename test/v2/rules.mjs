// Payee budgets, standing orders, the calendar, and the one-transaction route.
import * as L from './lib.mjs';import {kit} from './kit.mjs';const {V,f,Z,ADDR:A,hex,k,enc}=L;const ver=process.argv[2]||'1.4.1';
const K=await kit(ver),{S,G,g,E}=K,D=86400n,PQ='PostQuantumApprovalRequired';
const day=(y,m,d,h=0)=>BigInt(Date.UTC(y,m-1,d,h)/1000),T0=day(2027,1,31,12),LAST=50000;
const a=L.mlKey(),n1=L.mlKey(),paper=L.slhKey(),P=K.policy(1,[a],paper),N=K.policy(1,[n1],L.slhKey());
const SHOP='0x0000000000000000000000000000000000005405',BOB='0x0000000000000000000000000000000000000b0b',THIEF='0x00000000000000000000000000000000000bad00';
const pay=(v=1n,to=SHOP)=>({to,v}),rule=(cap,period,last=LAST,to=SHOP,t=Z)=>({to:G,d:g('setPayee',[t,to,cap,period,last])});
const order=(x,runs,period,last=LAST)=>({to:G,d:g('setOrder',[x.to,x.v||0n,x.d||'0x',x.op||0,runs,period,last])});
const cfg=p=>({to:G,d:g('configure',[p.addr])}),vet=fl=>g('veto',[S,P.proof('Veto',V.pad(hex(fl)),a)]);
const on=(t=T0)=>[K.at(t),['ok','create',K.PF,K.create],['ok','enroll',G,P.enroll()],['ok','enroll new',G,N.enroll()],];
const inst=async()=>['ok','install',S,await K.exec(K.install(P),0n)];
const ap=(x,n)=>K.pq(x,n,P,a);
const left=(id,want)=>['ok','remaining is '+want,G,g('remaining',[id]),r=>BigInt(r)===BigInt(want)];
const payee=(s,t,to,gen=0n)=>k(enc(['address','uint256','address','address'],[s,gen,t,to]));

// The contract's calendar against an independent model built on JavaScript's Date: random amounts at the last and first
// second of every month, across leap years and the 2100 century rule. The model says whether each payment must pass.
{const ts=[];for(const y of [2027,2028,2030,2099,2100,2101])for(let m=y===2027?2:1;m<=12;m++)ts.push(day(y,m,1)-1n,day(y,m,1));
 const steps=[...on(),await inst(),['ok','monthly budget of 5',S,await ap(rule(5n,2,16777215),1n)]],used={};let n=2n,yes=0,no=0;
 for(const t of ts)for(let i=0;i<2;i++){const iso=new Date(Number(t)*1000).toISOString(),m=iso.slice(0,7),v=1+Math.floor(Math.random()*5),ok=(used[m]||0)+v<=5;
  if(ok)used[m]=(used[m]||0)+v;ok?yes++:no++;if(!i)steps.push(K.at(t));steps.push([ok?'ok':PQ,`${iso.slice(0,19)} pay ${v}, model says ${ok?'yes':'no'}`,S,await K.exec(pay(BigInt(v)),ok?n++:n)])}
 await K.run(`calendar months (${yes} must pass, ${no} must not)`,steps)}
await K.run('weeks start on Monday, days at midnight UTC',[...on(),await inst(),['ok','weekly 5',S,await ap(rule(5n,1),1n)],K.at(day(2027,2,1)),['ok','Monday',S,await K.exec(pay(5n),2n)],K.at(day(2027,2,7,23)),[PQ,'Sunday, same week',S,await K.exec(pay(1n),3n)],K.at(day(2027,2,8)),['ok','next Monday',S,await K.exec(pay(5n),3n)],
 ['ok','daily 5',S,await ap(rule(5n,0),4n)],[PQ,'ATTACK an edit to daily reopens the spent week',S,await K.exec(pay(1n),5n)],K.at(day(2027,2,9)),['ok','next day',S,await K.exec(pay(5n),5n)],K.at(day(2027,2,9,23)),[PQ,'same day',S,await K.exec(pay(1n),6n)],K.at(day(2027,2,10)),['ok','day after',S,await K.exec(pay(5n),6n)]]);

const idP=payee(S,Z,SHOP),lastDay=Number(T0/D)+1;
await K.run('editing and ending budgets',[...on(),await inst(),['ok','5 a month, ends tomorrow',S,await ap(rule(5n,2,lastDay),1n)],['ok','the on-chain id matches ours',G,g('payeeRule',[S,Z,SHOP]),r=>r===idP],
 ['ok','pay 4',S,await K.exec(pay(4n),2n)],left(idP,1),['ok','raise to 6: what was spent stays spent',S,await ap(rule(6n,2,lastDay),3n)],left(idP,2),[PQ,'ATTACK edit reopened the budget',S,await K.exec(pay(3n),4n)],['ok','pay 2',S,await K.exec(pay(2n),4n)],
 ['ok','lower to 1',S,await ap(rule(1n,2,lastDay),5n)],left(idP,0),[PQ,'nothing left',S,await K.exec(pay(1n),6n)],K.at(day(2027,2,1)),['ok','new month',S,await K.exec(pay(1n),6n)],K.at(day(2027,3,1)),[PQ,'ended, although the new month is unspent',S,await K.exec(pay(1n),7n)],left(idP,0),
 [['BadRule','GS013'],'a rule that already ended',S,await ap(rule(1n,2,lastDay),7n)],[['BadRule','GS013'],'unnamed payee',S,await ap(rule(1n,2,LAST,Z),7n)],[['BadRule','GS013'],'the Safe itself as token',S,await ap(rule(1n,2,LAST,SHOP,S),7n)],
 ['ok','remove',S,await ap(rule(0n,2,0),7n)],[PQ,'removed',S,await K.exec(pay(1n),8n)]]);

const roll=K.batch([[SHOP,'0x',0,3n],[BOB,'0x',0,4n]]),roll2=K.batch([[SHOP,'0x',0,3n],[THIEF,'0x',0,4n]]),evilBatch={to:A.ROGUE,op:1,d:f('setSlot',[0n,1n])};
const nested=K.batch([[S,f('setGuard',[Z])]]),badMs={...roll,to:'0x38869bf66a61cF6bDB996A6aE40D5853Fd43B526'};
await K.run('standing payroll order',[...on(),await inst(),[PQ,'ATTACK owners create an order',S,await K.exec(order(roll,1n,2),1n)],['NotProtected','ATTACK stranger creates an order',G,g('setOrder',[SHOP,1n,'0x',0,1n,0,LAST])],
 ['ok','one exact payroll a month',S,await ap(order(roll,1n,2),1n)],['ok','January payroll, no phone',S,await K.exec(roll,2n)],[PQ,'ATTACK twice in a month',S,await K.exec(roll,3n)],K.at(day(2027,2,1)),
 [PQ,'ATTACK one payee swapped',S,await K.exec(roll2,3n)],[PQ,'ATTACK as a plain call',S,await K.exec({...roll,op:0},3n)],[PQ,'ATTACK with refund',S,await K.exec({...roll,bg:1n,gp:1n,rr:THIEF},3n)],[PQ,'ATTACK with safeTxGas',S,await K.exec({...roll,sg:1n},3n)],[PQ,'ATTACK with value',S,await K.exec({...roll,v:1n},3n)],
 ['ok','February payroll',S,await K.exec(roll,3n)],['ok','stays protected',G,g('level',[S]),r=>BigInt(r)>0n],K.at(day(2027,3,1)),['ok','phone vetoes: rules freeze',G,vet(T0)],[PQ,'ATTACK run while frozen',S,await K.exec(roll,4n)],['ok','any approval unfreezes',S,await ap(pay(),4n)],['ok','March payroll',S,await K.exec(roll,5n)],
 K.at(day(2027,4,1)),['ok','rotate keys',S,await ap(cfg(N),6n)],[PQ,'order gone with the old keys',S,await K.exec(roll,7n)]]);
await K.run('orders that must never exist',[...on(),await inst(),
 [['BadRule','GS013'],'delegatecall to unknown code',S,await ap(order(evilBatch,1n,2),1n)],[['BadRule','GS013'],'delegatecall to the full MultiSend',S,await ap(order(badMs,1n,2),1n)],[['BadRule','GS013'],'call to the Safe',S,await ap(order({to:S,d:f('setGuard',[Z])},1n,2),1n)],[['BadRule','GS013'],'call to Countersign',S,await ap(order(cfg(N),1n,2),1n)],[['BadRule','GS013'],'operation 2',S,await ap(order({to:SHOP,op:2},1n,2),1n)],
 ...await (async()=>{const B=['BadRule','GS013'],bt=(d,to)=>({to:to||A.MS,op:1,d});const raw=x=>f('multiSend',[x]);return [
 [B,'batch that removes the guard',S,await ap(order(nested,1n,2),1n)],[B,'hidden behind a payment',S,await ap(order(K.batch([[SHOP,'0x',0,3n],[S,f('setGuard',[Z])]]),1n,2),1n)],[B,'batch that calls Countersign',S,await ap(order(K.batch([[G,g('configure',[N.addr])]]),1n,2),1n)],
 [B,'zero address means the Safe on 1.5.0',S,await ap(order({...K.batch([[Z,f('setGuard',[Z])]]),to:'0xA83c336B20401Af773B6219BA5027174338D1836'},1n,2),1n)],[B,'item longer than the batch',S,await ap(order(bt(raw(V.concat(['0x00',SHOP,V.pad('0x1'),V.pad('0x5')]))),1n,2),1n)],[B,'truncated item',S,await ap(order(bt(raw('0x00')),1n,2),1n)],[B,'empty batch',S,await ap(order(bt(raw('0x')),1n,2),1n)],[B,'other selector',S,await ap(order(bt('0x12345678'),1n,2),1n)],
 ['ok','honest payroll still accepted',S,await ap(order(roll,1n,2),1n)],['ok','and runs',S,await K.exec(roll,2n)]]})()]);

const p1=pay(1n),h1=K.hash(p1,1n),pr=P.proof('Transaction',h1,a),bad=pay(9n,THIEF);
const raw=async(x,n)=>K.exec(x,n);
{const zb={...K.batch([[Z,f('setGuard',[Z])]]),to:'0xA83c336B20401Af773B6219BA5027174338D1836'};await K.run('fact: zero address in MultiSendCallOnly 1.5.0',[...on(),await inst(),['ok','approved batch to address(0) runs',S,await ap(zb,1n)],['ok','and it removed the guard',G,g('level',[S]),r=>BigInt(r)===0n]]);}
await K.run('execute(): approve and run in one transaction',[...on(),await inst(),
 [PQ,'ATTACK approved hash, other payment',G,(await K.exec(bad,1n,pr,h1)).data],['BadCall','ATTACK use it to call something else on the Safe',G,g('execute',[S,h1,pr,f('setGuard',[Z])])],['BadCall','empty call',G,g('execute',[S,h1,pr,'0x'])],['NotProtected','ATTACK aim it at a token',G,g('execute',[A.USDT0,h1,pr,await raw(p1,1n)])],
 ['GS020','ATTACK phone without owners',G,g('execute',[S,h1,pr,f('execTransaction',[SHOP,1n,'0x',0,0n,0n,0n,Z,Z,'0x'])])],
 ['ok','budget for the shop',S,await ap(rule(5n,2),1n)],['NotExecuted','ATTACK approval for A, while B slips through on a budget',G,g('execute',[S,K.hash(p1,9n),P.proof('Transaction',K.hash(p1,9n),a),await raw(p1,2n)])],left(idP,5),
 ['ok','approved payment leaves the budget alone',S,await ap(p1,2n)],left(idP,5),[PQ,'ATTACK approval left over in the same transaction',S,await K.exec(bad,3n)],['GS026','replay',S,await ap(p1,2n)],
 ['ok','an approved payment that fails uses the nonce, as in any Safe',S,await ap({to:A.USDT0,d:f('transfer',[SHOP,1n]),sg:100000n},3n)],[PQ,'ATTACK nothing is left approved',S,await K.exec(bad,4n)],
 ['ok','two approved payments nested',S,await ap(K.batch([[G,(await ap(p1,5n)).data],[G,(await ap(p1,6n)).data]]),4n)],[PQ,'ATTACK after nesting',S,await K.exec(bad,7n)]]);
await K.run('old rules never come back with old keys',[...on(),await inst(),['ok','budget',S,await ap(rule(5n,2),1n)],['ok','order',S,await ap(order(roll,1n,2),2n)],['ok','leave',S,await ap({to:S,d:f('setGuard',[Z])},3n)],
 ['ok','come back with the same keys',S,await K.exec(K.batch([[S,f('setGuard',[G])],[G,g('configure',[P.addr])]]),4n)],[PQ,'ATTACK old budget',S,await K.exec(pay(1n),5n)],[PQ,'ATTACK old order',S,await K.exec(roll,5n)],
 ['ok','budget again',S,await K.pq(rule(5n,2),5n,P,a,undefined,1)],['ok','works',S,await K.exec(pay(1n),6n)],['ok','to new keys',S,await K.pq(cfg(N),7n,P,a,undefined,1)],['ok','and back',S,await K.pq(cfg(P),8n,N,n1,undefined,2)],[PQ,'ATTACK budget from two changes ago',S,await K.exec(pay(1n),9n)],['ok','generation 3',G,g('state',[S]),r=>BigInt('0x'+r.slice(66,130))===3n]]);
await K.run('review: joint payment, veto, joint payment in one second',[...on(),await inst(),['ok','budget',S,await ap(rule(5n,2),1n)],['ok','veto',G,vet(T0)],[PQ,'veto in the same second freezes rules',S,await K.exec(pay(),2n)],
 ['ok','approved payment, same second',S,await ap(pay(),2n)],['ok','freeze is over',G,g('state',[S]),r=>BigInt('0x'+r.slice(194,258))===0n],['ok','budget works again',S,await K.exec(pay(),3n)],['AlreadyVetoed','ATTACK same veto again at once',G,vet(T0)],K.at(T0+1n),['BadSignature','ATTACK same veto again later',G,vet(T0)],['ok','a new veto freezes again',G,vet(T0+1n)],['AlreadyVetoed','vetoes cannot push the date ahead',G,vet(T0+2n)],[PQ,'frozen',S,await K.exec(pay(),4n)],
 K.at(T0+D),['ok','approved payment next day',S,await ap(pay(),4n)],['ok','budget works',S,await K.exec(pay(),5n)],
 K.at(T0+2n*D),['ok','owners announce an exit',G,await K.esc(N.addr,T0+D)],['ok','it is pending',G,g('pendingEscape',[S]),r=>BigInt('0x'+r.slice(66))>0n],['ok','approved payment, same second',S,await ap(pay(),6n)],['ok','exit is void',G,g('pendingEscape',[S]),r=>BigInt(r)===0n],
 K.at(T0+33n*D),[PQ,'ATTACK use the void exit',S,await K.exec(cfg(N),7n)]]);
const zero={to:Z,d:f('transfer',[SHOP,5n])};
await K.run('review: a call to nobody must not use up an OKB budget',[...on(),await inst(),['ok','OKB budget',S,await ap(rule(5n,2),1n)],[PQ,'ATTACK address(0).transfer(shop, 5)',S,await K.exec(zero,2n)],left(idP,5),['ok','the real payment works',S,await K.exec(pay(5n),2n)]]);
const B2={'0xA83c336B20401Af773B6219BA5027174338D1836':'1.5.0','0xA1dabEF33b3B82c7814B6D82A79e50F4AC44102B':'1.3.0, second address','0x40A2aCCbd92BCA938b02010E17A5b8929b49130D':'1.3.0'};
{let n=1n;const st=[];for(const [to,v] of Object.entries(B2))st.push(['ok','order through MultiSendCallOnly '+v,S,await ap(order({...roll,to},1n,2),n++)],['ok','it runs',S,await K.exec({...roll,to},n++)],[PQ,'ATTACK twice',S,await K.exec({...roll,to},n)]);await K.run('review: every batch contract Safe registers for X Layer',[...on(),await inst(),...st])}
// The payee is a contract that calls execute() for the next payment while it is being paid.
{const PAYEE='0x000000000000000000000000000000000000ca11',hA=K.hash(pay(7n),9n),inner=(await ap(pay(2n),3n)).data,len=V.size(inner);
 // code: copy everything after byte 64 to memory, call Countersign with it, stop
 const prog=V.concat(['0x61',hex(len,{size:2}),'0x6040','0x5f39','0x5f5f61',hex(len,{size:2}),'0x5f5f73',G,'0x5af100']),full=V.concat([V.pad(prog,{dir:'right',size:64}),inner]);
 await K.run('review: a nested execute() must not hide that the approved payment never ran',[...on(),await inst(),['ok','budget for a contract payee',S,await ap(rule(5n,2,LAST,PAYEE),1n)],
  ['NotExecuted','ATTACK execute(A) reports success while B and C ran',G,g('execute',[S,hA,P.proof('Transaction',hA,a),await K.exec(pay(1n,PAYEE),2n)])],
  ['ok','control: the same payment alone runs the nested one',S,await K.exec(pay(1n,PAYEE),2n)],['GS026','nonce 3 is used',S,await K.exec(pay(2n),3n)]],{[PAYEE]:{code:full}})}
await K.run('review: nothing approved for old keys returns with them',[...on(),await inst(),['ok','approve nonce 5 ahead',G,g('approve',[S,[K.hash(pay(),5n)],P.proof('Transaction',K.hash(pay(),5n),a)])],['ok','to new keys',S,await ap(cfg(N),1n)],['ok','and back',S,await K.pq(cfg(P),2n,N,n1,undefined,1)],
 ['BadSignature','ATTACK proof from before the change',S,await ap(pay(),3n)],['ok','proof for now',S,await K.pq(pay(),3n,P,a,undefined,2)],['ok','next',S,await K.pq(pay(),4n,P,a,undefined,2)],[PQ,'ATTACK stored approval from before the change',S,await K.exec(pay(),5n)],['ok','decision reads as none',G,g('decision',[S,K.hash(pay(),5n)]),r=>BigInt(r)===0n]]);
console.log(`\n[${ver}] rules ${K.stats().join('/')} passed`);process.exit(K.stats()[0]===K.stats()[1]?0:1);

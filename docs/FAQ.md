# Fair questions

## OKX Wallet is getting a post-quantum upgrade. Why is this needed?

The upgrade protects one account. It does not change what a Safe accepts from its other owners. Teams move one owner at a time, and until the last one has moved, the Safe is as weak as its ordinary keys. Countersign puts a post-quantum signature on the shared money from the first day. The upgrade also has a side effect: once an account turns its ordinary key off, X Layer refuses that key's signatures, and the Safe versions we tested (1.3.0, 1.4.1 and 1.5.0) can no longer count that owner's ordinary signature. A 2-of-3 Safe with two such owners cannot collect enough ordinary signatures. Countersign's app notices such owners. On every version it lets them approve on-chain. On Safe 1.5.0 they can also sign with their post-quantum key, without a transaction: the Safe then asks their account whether the signature is right. [The test](../test/upgraded-owner.mjs) simulates both against the live contracts, with a real account that made the switch and with accounts from OKX's factory. No released OKX Wallet has been tried.

## Why a guard, and not a new wallet?

A guard is part of the Safe itself. It is asked about every transaction the owners sign, whichever site or script sends it, so stolen owner keys cannot go around our app. The [security model](SECURITY.md) covers modules and allowances that were set up earlier.

## Is this needed now? Is there a quantum computer that can do this?

No such computer is known today. Stolen keys are today's problem, and a required second key on another device answers it now. That this key also uses a post-quantum signature means it does not have to be replaced later, when the owners' ordinary keys may no longer be enough.

## Why not one more owner, or a hardware wallet for each owner?

Use hardware wallets too. They keep an owner's key off a laptop, and Countersign works with them.

What a Safe cannot do is make one particular key required. In a 2-of-3 Safe any two keys are enough, so a third or fourth owner is one more key a thief may take instead of the others. The other way is that all owners must sign, and then one lost key locks the money for good. Countersign makes the approval required and still has two ways back: the 24 words on paper, and a public wait of 7 to 30 days.

## Why not make a post-quantum account one more owner?

With a 2-of-3 Safe, two stolen ordinary keys would still be enough. The post-quantum approval has to be required, not optional.

## Safe plans its own post-quantum co-signer. What then?

[Safe aims for March 2027](https://safe.global/pq) and says that co-signer will not cover third-party guards. Countersign works on X Layer today, and a team can leave for Safe's version with one approved transaction. Safe also advises teams that use third-party guards to plan a move to its own Policy Engine. Nothing here stands in the way of that: the Safe stays an ordinary Safe, with the same address and owners. If all approval keys are lost, the owners can still leave after the public wait.

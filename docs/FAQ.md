# Fair questions

## OKX Wallet is getting a post-quantum upgrade. Why is this needed?

The upgrade protects one account. It does not change what a Safe accepts from its other owners. Teams move one owner at a time, and until the last one has moved, the Safe is as weak as its ordinary keys. Countersign puts a post-quantum signature on the shared money from the first day. The upgrade also has a side effect: once an account turns its ordinary key off, X Layer refuses that key's signatures, and the Safe versions we tested (1.3.0, 1.4.1 and 1.5.0) can no longer count that owner's ordinary signature. A 2-of-3 Safe with two such owners cannot collect enough ordinary signatures. Countersign's app notices such owners. On every version it lets them approve on-chain. On Safe 1.5.0 they can also sign with their post-quantum key, without a transaction: the Safe then asks their account whether the signature is right. [The test](../test/upgraded-owner.mjs) simulates both against the live contracts, with a real account that made the switch and with accounts from OKX's factory. No released OKX Wallet has been tried.

## Why a guard, and not a new wallet?

A guard is part of the Safe itself. It is asked about every transaction the owners sign, whichever site or script sends it, so stolen owner keys cannot go around our app. The [security model](SECURITY.md) covers modules and allowances that were set up earlier.

## Why not make a post-quantum account one more owner?

With a 2-of-3 Safe, two stolen ordinary keys would still be enough. The post-quantum approval has to be required, not optional.

## Safe plans its own post-quantum co-signer. What then?

[Safe aims for March 2027](https://safe.global/pq) and says that co-signer will not cover third-party guards. Countersign works on X Layer today, and a team can leave for Safe's version with one approved transaction. If all approval keys are lost, the owners can still leave after the public wait.

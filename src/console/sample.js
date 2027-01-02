// Our own test Safe on X Layer mainnet, used as the example on the site. It is not a customer's. Its story is in
// deployments/test-safe-v2-196.json; whatever the screens show about these transactions is read from the chain.
export const SAMPLE = '0x0fd93e1e27B2599207726e59456E13b76645c4da';
/** Refused payments leave no trace that can be searched for, so the example names its own. `nonce` is the number they tried to use. */
export const REFUSED = { [SAMPLE]: [{ tx: '0xb264f2212e6e5d8a1ce5e80bf8a6e155fbfe0fd88df41c59de020bbd33a239a9', nonce: 4n }] };
export const PROOF = [
  ['theft', '0xb264f2212e6e5d8a1ce5e80bf8a6e155fbfe0fd88df41c59de020bbd33a239a9', '0.0000016'],
  ['phone', '0x6f771144df1694a5fdb31dcb3f7718681505513b144610e6011933e7a915b630', '0.0000034'],
  ['paper', '0x1be98dbe9db72f8c5cb3bde271b2e49c872c49cec5a072d924075952d4a311a2', '0.0000070'],
  ['budget', '0xdcd7c355ccdc835604698a0f1c73ee364f987b4e15d4fd79cb1b73d82d40d6d8', '0.0000019'],
  // another of our test Safes, where both approvers are needed; the fee is for both approvals
  ['both', '0x646e569ab1189a61c96fd7b5fa204e13f8c1ae5198cf2f789c17b4cf0b69378d', '0.0000238', '2027-01-02'],
];
/** The example's own page, with one of its refused and one of its approved payments beside the simulation. */
export const SAMPLE_PAGE = `/safe/${SAMPLE}#theft=${PROOF[0][1]}&paid=${PROOF[1][1]}`;

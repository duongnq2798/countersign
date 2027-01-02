export type ErrorCode =
  | 'bad-input' | 'wrong-chain' | 'no-answer' | 'not-a-safe' | 'not-supported' | 'not-protected' | 'already-protected' | 'other-guard' | 'modules'
  | 'not-understood' | 'wrong-key' | 'bad-seed' | 'bad-approval' | 'not-enough-approvals' | 'not-enough-owners' | 'not-its-turn' | 'refused' | 'expired'
  | 'objections-ended' | 'keys-not-published' | 'no-rule' | 'exists';

/** Every error this package makes. `code` is stable and meant for programs, `message` is meant for people. */
export class CountersignError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options as ErrorOptions);
    this.name = 'CountersignError';
    this.code = code;
  }
}
export const fail = (code: ErrorCode, message: string, cause?: unknown): never => { throw new CountersignError(code, message, cause === undefined ? undefined : { cause }); };

/** What X Layer's most common refusals mean. Names are the contract's own, `GS…` codes are Safe's. */
const WHY: Record<string, string> = {
  PostQuantumApprovalRequired: 'The owners alone cannot do this. It needs a post-quantum approval, or a budget or payroll that it fits.',
  BadSignature: 'A post-quantum signature is wrong, missing, or not by these keys.',
  Expired: 'The approval has run out.',
  Refused: 'An approver has refused this transaction.',
  NotProtected: 'This Safe is not protected by Countersign.',
  NotExecuted: 'What ran was not the transaction that was approved.',
  BadPolicy: 'These approval keys do not belong to this Safe, or are not published.',
  BadRule: 'This budget or payroll is not allowed: its last day has passed, or it pays the Safe itself.',
  BadCall: 'Only a complete execTransaction call can be executed.',
  UnknownSafe: 'This is not one of the Safe versions that Countersign works with.',
  WrongGuard: 'The Safe does not use Countersign as its guard.',
  WrongHandler: 'The Safe does not use the Countersign handler.',
  ModulesPossible: 'The Safe has a module that could move its money past the guard.',
  VetoPowerEnded: 'Objections no longer count: 30 days have passed since the first one.',
  AlreadyVetoed: 'Somebody objected in this very second.',
  GS013: 'The payment itself failed, for example because the Safe holds too little.',
  GS020: 'There are too few owner signatures.',
  GS026: 'An owner signature is wrong, twice there, or not for this transaction and number.',
};
export const meaning = (reason: string): string => WHY[reason] ?? 'X Layer refused this call.';

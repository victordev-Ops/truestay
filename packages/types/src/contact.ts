/**
 * Shared public-content guard used by web and mobile listing flows.
 * Personal phone numbers, emails and website links must not appear in
 * publicly displayed listing fields.
 */
export function hasPublicContactDetails(value: string): boolean {
  return (
    /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(value) ||
    /\b(?:https?:\/\/|www\.)\S*/i.test(value) ||
    /(?:^|[^0-9])(?:[+]?234|0)[\s().-]*[0-9](?:[\s().-]*[0-9]){9}(?:[^0-9]|$)/.test(value)
  );
}

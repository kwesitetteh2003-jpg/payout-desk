// Map a free-text provider failure reason to a Payout Desk failure code.
// Deterministic on purpose: the same input always gives the same code, so the
// panel works with no AI and the result can be unit tested.
import { FAILURE_CODES as C } from './runbooks.js';

const RULES = [
  { code: C.DUPLICATE, re: /duplicate|already (been )?(used|processed)|reference.*exists/i },
  { code: C.NAME_MISMATCH, re: /name.*(mismatch|does not match|not match)|mismatch.*name/i },
  { code: C.INVALID_ACCOUNT, re: /(invalid|unknown|not found|could not resolve|unresolved|does not exist).*(account|wallet|number|recipient|msisdn)|(account|wallet|number|recipient).*(invalid|not found|does not exist)/i },
  { code: C.INSUFFICIENT_FLOAT, re: /insufficient (balance|funds|float)|balance.*(low|insufficient)|not enough/i },
  { code: C.LIMIT_EXCEEDED, re: /limit|exceed|maximum|cap reached/i },
  { code: C.TIMEOUT, re: /time ?d? ?out|timeout|no response|pending too long/i },
  { code: C.PROVIDER_UNAVAILABLE, re: /unavailable|outage|service down|downtime|try again later|network error|5\d\d/i },
];

export function classifyFailure({ reason = '', event = '' } = {}) {
  const text = String(reason || '');
  for (const rule of RULES) {
    if (rule.re.test(text)) return rule.code;
  }
  if (/reversed/i.test(String(event)) || /revers/i.test(text)) return C.REVERSED;
  return C.UNKNOWN;
}

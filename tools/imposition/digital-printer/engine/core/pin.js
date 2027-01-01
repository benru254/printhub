// The customer's 4-digit PIN. Same check on the phone (while typing) and on the server.

// Why this PIN is not good enough, or '' when it is fine.
export function pinProblem(pin, phone = '') {
  const p = String(pin || '');
  if (!/^\d{4}$/.test(p)) return 'The PIN is 4 numbers.';
  const step = p.split('').slice(1).map((d, i) => (Number(d) - Number(p[i]) + 10) % 10);
  if (step.every((s) => s === step[0]) && [0, 1, 9].includes(step[0])) return 'That PIN is too easy to guess, like 1111 or 1234. Choose another one.';
  if (['1212', '2580', '0852', '1122', '2000', '2024', '2025', '2026', '2027'].includes(p)) return 'Many people use that PIN. Choose another one.';
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length >= 9 && `0${digits.slice(-9)}`.includes(p)) return 'That PIN is part of your phone number. Choose another one.';
  return '';
}

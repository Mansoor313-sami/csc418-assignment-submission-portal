// Validation rules shared by the browser form, the server and the tests.
export const FIELDS = {
  name: 'Student name',
  registration: 'Registration number',
  title: 'Assignment title',
  url: 'Submission URL'
};

export function validateSubmission(input) {
  const errors = {};
  for (const [field, label] of Object.entries(FIELDS)) {
    if (field !== 'registration' && (typeof input[field] !== 'string' || !input[field].trim())) errors[field] = `${label} is required.`;
    else if (input[field].length > 500) errors[field] = `${label} is too long.`;
  }
  if (!errors.url) {
    try {
      const url = new URL(input.url.trim());
      if (!['https:', 'http:'].includes(url.protocol) || !url.hostname.includes('.')) throw new Error('Invalid URL');
    } catch { errors.url = 'Enter a valid HTTP or HTTPS submission URL.'; }
  }
  return errors;
}

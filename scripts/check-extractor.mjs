import { extractWithClaude } from './update.mjs';
import { checkExtraction } from './extraction.mjs';

try {
  const result = await extractWithClaude('This is a preflight test, not a real event. No official pages are supplied. Return dates and accreditation with state unreadable, all nullable values null, empty evidence arrays, and note "No official pages supplied for this preflight.".');
  checkExtraction(result,[]);
  console.log('Claude subscription authentication and structured extraction succeeded. No calendar data was changed.');
} catch(error) {
  console.error(error.message);
  process.exitCode=1;
}

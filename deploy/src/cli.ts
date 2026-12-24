import { dispatch } from './commands.ts';
import { productionIo } from './production.ts';

const cmd = process.argv[2] ?? '';
const code = await dispatch(cmd, productionIo());
process.exit(code);

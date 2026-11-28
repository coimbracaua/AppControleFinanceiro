import {createNeonQuery,createStorageStatus} from '../lib/neon-storage.js';

// Preview-only connectivity check. It never reads financial records or credentials.
export default createStorageStatus(
 createNeonQuery(process.env.DATABASE_URL),
 process.env.VERCEL_ENV==='preview'&&process.env.FINANCE_STORAGE==='neon'
);

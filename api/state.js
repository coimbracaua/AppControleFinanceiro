import {handler} from '../lib/vercel-storage.js';
import {apiHandler} from '../lib/error-log.js';
export default apiHandler('state',handler);

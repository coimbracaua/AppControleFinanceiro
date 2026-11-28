import {get,put,BlobPreconditionFailedError} from '@vercel/blob';
import {neon} from '@neondatabase/serverless';
import {createApp} from './vercel-core.js';

// Authentication stays in private Blob. Financial state changes only when enabled.
const useNeon = process.env.FINANCE_STORAGE === 'neon';
class FinanceConflict extends Error {}
let sql;
async function query(text, params) {
  try {
    if (!process.env.DATABASE_URL) throw new Error('Missing database configuration');
    sql ??= neon(process.env.DATABASE_URL);
    return await sql.query(text, params);
  } catch {
    const error = new Error('Armazenamento financeiro indisponível.');
    error.name = 'NeonStorageError';
    throw error;
  }
}
function revisionNumber(value) {
  const revision = Number(value);
  if (!Number.isSafeInteger(revision) || revision < 0) {
    const error = new Error('Revisão armazenada inválida.');
    error.name = 'NeonStorageError';
    throw error;
  }
  return revision;
}
const store = {
  async read(path) {
    if (useNeon && path === 'finance/owner.json') {
      const rows = await query('SELECT data, revision FROM public.finance_state WHERE user_id = $1', ['owner']);
      if (!rows.length) return null;
      const revision = revisionNumber(rows[0].revision);
      return {value: {data: rows[0].data, revision}, etag: String(revision)};
    }
    const result = await get(path, {access:'private', useCache:false});
    if (!result) return null;
    return {value:await new Response(result.stream).json(), etag:result.blob.etag};
  },
  async write(path, value, etag) {
    if (useNeon && path === 'finance/owner.json') {
      const expected = etag == null ? 0 : revisionNumber(etag);
      if (value.revision !== expected + 1) throw new FinanceConflict();
      const params = ['owner', JSON.stringify(value.data), value.revision];
      const rows = etag == null
        ? await query('INSERT INTO public.finance_state (user_id,data,revision) VALUES ($1,$2::jsonb,$3) ON CONFLICT (user_id) DO NOTHING RETURNING revision', params)
        : await query('UPDATE public.finance_state SET data=$2::jsonb, revision=$3 WHERE user_id=$1 AND revision=$4 RETURNING revision', [...params, expected]);
      if (rows.length !== 1) throw new FinanceConflict();
      return {etag:String(rows[0].revision)};
    }
    return put(path,JSON.stringify(value),{access:'private',contentType:'application/json',addRandomSuffix:false,allowOverwrite:!!etag,...(etag?{ifMatch:etag}:{})});
  },
  conflict(error) {
    return error instanceof FinanceConflict || error instanceof BlobPreconditionFailedError || /already exists/i.test(error.message);
  }
};
const app = createApp(store,{setupHost:'appfinanceiro-coimbracaua.vercel.app'});
export const handler = (req,res,route) => app(req,res,route);

import { json, type Data, type Env } from '../env';

export const onRequestGet: PagesFunction<Env, string, Data> = async ({ data }) => json(data.user);

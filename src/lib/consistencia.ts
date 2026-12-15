import { db } from '@/lib/db';
import { materiasRelacionadas } from '../../scripts/consistencia.mjs';

// Matérias publicadas que podem citar a mesma estreia/lançamento (#267), para o /admin comparar datas.
export const relatedPosts = (post: Record<string, unknown>) => materiasRelacionadas(db, post);

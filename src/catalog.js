/**
 * 模型能力目录。
 *
 * Capy 的 `-ads` 免费变体是隐藏的，不出现在 `GET /app/models` 里，
 * 所以档位要从对应的基础模型推。推不到就用默认表，绝不因为目录拉不到而没有档位可选。
 *
 * @module src/catalog
 */

/** 隐藏的免费变体 -> 目录里的基础模型 */
const BASE_ALIAS = Object.freeze({
  'deepseek/deepseek-v4.1-flash-ads': 'deepseek/deepseek-v4.1-flash-1017',
  'zai/glm-5.3-flash-ads': 'zai/glm-5.3-flash',
  'particle/particle-1': 'particle/particle-1',
})

/** 目录拉不到时的兜底档位（按实测）。 */
const FALLBACK_EFFORTS = Object.freeze({
  'deepseek/deepseek-v4.1-flash-ads': ['low', 'high', 'max'],
  'zai/glm-5.3-flash-ads': ['low', 'high', 'max'],
  'particle/particle-1': ['low', 'medium', 'high'],
})

export const DEFAULT_EFFORT = Object.freeze({
  // 默认给最强档
  'deepseek/deepseek-v4.1-flash-ads': 'max',
  'zai/glm-5.3-flash-ads': 'max',
  'particle/particle-1': 'high',
})

/**
 * 兜底档位表：目录整个拉不到时也要能给出可选档位，
 * 否则管理页只剩一个 default，用户以为设置丢了。
 *
 * @param {string[]} exposedIds
 */
export function fallbackCaps(exposedIds) {
  const out = {}
  for (const id of exposedIds) {
    const efforts = FALLBACK_EFFORTS[id] ?? ['low', 'medium', 'high']
    out[id] = { efforts, defaultEffort: DEFAULT_EFFORT[id] ?? efforts[Math.floor(efforts.length / 2)], context: null, output: null }
  }
  return out
}

/**
 * 拉目录并算出每个对外模型可选的思考档位。
 *
 * @param {(path: string) => Promise<any>} request CapyClient.request
 * @param {string[]} exposedIds 对外暴露的模型 id
 * @returns {Promise<Record<string, { efforts: string[], defaultEffort: string, context: number|null, output: number|null }>>}
 */
export async function resolveModelCaps(request, exposedIds) {
  let catalog = []
  try {
    catalog = await request('/models')
  } catch {
    catalog = []
  }
  const byId = new Map((Array.isArray(catalog) ? catalog : []).map((m) => [m.id, m]))
  const out = {}
  for (const id of exposedIds) {
    const base = BASE_ALIAS[id] ?? id
    const hit = byId.get(base) ?? byId.get(id)
    const efforts = Array.isArray(hit?.efforts) && hit.efforts.length > 0
      ? hit.efforts
      : (FALLBACK_EFFORTS[id] ?? ['low', 'medium', 'high'])
    out[id] = {
      efforts,
      defaultEffort: hit?.defaultEffort ?? DEFAULT_EFFORT[id] ?? efforts[Math.floor(efforts.length / 2)],
      context: hit?.limits?.context ?? null,
      output: hit?.limits?.output ?? null,
    }
  }
  return out
}

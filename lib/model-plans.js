/** Plan visibility rules for the conversation model picker. */
export const TEAM_ONLY_MODELS = Object.freeze(new Set([
  'qwen3.6-plus', 'kimi-k3.1-pro', 'kimi-k2.7-code', 'kimi-k2.6', 'kimi-k2.5', 'MiniMax-M2.5',
  'glm-5.1', 'glm-5',
]))

export function isPersonalPlan(plan) { return String(plan ?? '').startsWith('personal-') }
export function isTeamPlanId(plan) { return String(plan ?? '').startsWith('team-') }

/** Whether a model should be advertised in the picker for the selected plan. */
export function isModelVisibleForPlan(id, model, plan) {
  if (!isPersonalPlan(plan)) return true
  if (TEAM_ONLY_MODELS.has(id)) return false
  if (Array.isArray(model?.plans) && model.plans.length > 0 && !model.plans.includes('personal')) return false
  return true
}

export function filterModelsForPlan(models, plan) {
  if (!Array.isArray(models)) return []
  return models.filter((model) => isModelVisibleForPlan(model?.id, model, plan))
}

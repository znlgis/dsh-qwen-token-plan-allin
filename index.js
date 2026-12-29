/**
 * @dsh-gis/dsh-qwen-token-plan-allin — DSH bundle entry.
 *
 * Compatibility: DSH >=0.4.0-rc.1 <0.5.0-0. Zero runtime imports from @deepseek-ai/*;
 * services other than `llm` are optional. The composition root lives in lib/app.js.
 *
 * Only named exports are used: the Cordis loader reads `apply` and `inject`/`Config`
 * from the module namespace. A default export beside them is unnecessary and can
 * shadow the inject metadata.
 */
export { apply, inject, name } from './lib/app.js'

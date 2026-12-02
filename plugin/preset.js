import {readFileSync} from 'node:fs'
import locale from './locale/zh.json' with {type: 'json'}

export const inject = ['loader', 'agentPresets']

// Cordis awaits an async entry and disposes the registered preset on reload.
export async function apply(ctx, {instructions}) {
  // Keep the installed standard composition, including profile overrides and its unevaluated Cordis expressions.
  const standard = Array.from(ctx.loader.entries()).find(({options}) =>
    options.name === '@deepseek-ai/dsh-agent-preset' && options.config?.id === 'standard')
  if (!standard) throw Error('无法创建故事板预设：未找到 DSH 标准预设')

  const guide = readFileSync(new URL('./preset-guide.md', import.meta.url), 'utf8').trimEnd()
  const text = [instructions, guide].filter(Boolean).join('\n\n')
  return ctx.agentPresets.register({
    id: 'solo-trpg-storyboard',
    name: locale.meta.title,
    description: locale.meta.description,
    plugins: [
      ...structuredClone(standard.options.config.plugins),
      {id: 'storyboard-instructions', name: 'nacha/instructions', config: {text}},
    ],
  })
}

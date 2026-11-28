export const inject = ['systemPrompt']

export function apply(ctx, {text}) {
  ctx.systemPrompt.section({
    name: 'solo-trpg-storyboard:editing',
    order: ctx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_SUFFIX') + 1,
    text,
  })
}

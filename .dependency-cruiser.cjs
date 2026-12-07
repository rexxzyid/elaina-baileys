module.exports = {
  forbidden: [
    {
      name: 'no-utils-folder',
      comment: 'src/Utils was removed; domain folders are the only home for modules.',
      severity: 'error',
      from: { path: '^src' },
      to: { path: '^src/Utils' }
    },
    {
      name: 'internal-stays-foundational',
      comment: 'src/internal may only depend on Defaults, Types, WABinary and crypto.',
      severity: 'error',
      from: { path: '^src/internal' },
      to: {
        path: '^src/(Socket|messages|media|protocol|auth|chat|newsletter|groups|username|telemetry|features|business|MessageBuilder|Store)'
      }
    },
    {
      name: 'crypto-stays-foundational',
      comment: 'src/crypto must not reach into transport or feature layers.',
      severity: 'error',
      from: { path: '^src/crypto' },
      to: {
        path: '^src/(Socket|messages|media|protocol|auth|chat|newsletter|groups|username|telemetry|features|business|MessageBuilder|Store)'
      }
    },
    {
      name: 'media-stays-low-level',
      comment: 'src/media may not depend on transport, features or persistence.',
      severity: 'error',
      from: { path: '^src/media' },
      to: {
        path: '^src/(Socket|auth|protocol|chat|newsletter|groups|username|telemetry|features|business|MessageBuilder|Store)'
      }
    },
    {
      name: 'auth-no-transport',
      comment: 'src/auth must not import Socket or feature modules.',
      severity: 'error',
      from: { path: '^src/auth' },
      to: {
        path: '^src/(Socket|messages|media|newsletter|groups|username|telemetry|features|business|MessageBuilder|Store)'
      }
    },
    {
      name: 'protocol-no-socket',
      comment: 'src/protocol is consumed by Socket and must never depend on it.',
      severity: 'error',
      from: { path: '^src/protocol' },
      to: { path: '^src/Socket' }
    },
    {
      name: 'feature-domains-no-socket',
      comment: 'chat, newsletter, groups and username are used by Socket, not the other way around.',
      severity: 'error',
      from: { path: '^src/(chat|newsletter|groups|username|business)' },
      to: { path: '^src/Socket' }
    }
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '^src/assets' },
    tsPreCompilationDeps: false,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default']
    },
    reporterOptions: {
      text: { highlightFocused: true }
    }
  }
};

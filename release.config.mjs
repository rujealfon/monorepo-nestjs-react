// semantic-release's default `angular` preset does not understand `feat!:` and
// only looks for `BREAKING CHANGE`, while commitlint (config-conventional)
// accepts both breaking-change spellings. Teach both plugins that syntax
// instead of loading the conventionalcommits preset, whose majors disagree
// with the release-notes-generator's bundled changelog writer.
const parserOpts = {
  headerPattern: /^(\w*)(?:\((.*)\))?!?: (.*)$/,
  breakingHeaderPattern: /^(\w*)(?:\((.*)\))?!: (.*)$/,
  noteKeywords: ['BREAKING CHANGE', 'BREAKING-CHANGE'],
  // The default note regex is case-insensitive and tolerates markdown, so an
  // ordinary body line like "Breaking change: none" would publish a major.
  // Require the plain upper-case form the Conventional Commits spec uses.
  notesPattern: (keywords) => new RegExp(`^(${keywords}):\\s*(.*)`),
}

export default {
  branches: ['main'],
  // Listed explicitly so the bundled npm plugin is not used: releases are
  // GitHub releases only, and nothing is published or versioned on disk.
  plugins: [
    [
      '@semantic-release/commit-analyzer',
      {
        parserOpts,
        // Listed because a matching custom rule suppresses the preset's
        // defaults; the highest match wins, so breaking reverts stay major.
        releaseRules: [
          { breaking: true, release: 'major' },
          { type: 'revert', release: 'patch' },
        ],
      },
    ],
    ['@semantic-release/release-notes-generator', { parserOpts }],
    // Releases and notes only: no PR or issue comments or labels, and no
    // "release failed" issue.
    [
      '@semantic-release/github',
      { successCommentCondition: false, failCommentCondition: false },
    ],
  ],
}

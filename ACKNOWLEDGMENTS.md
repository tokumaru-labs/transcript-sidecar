# Acknowledgments

The members-only caption recovery work was motivated by [なんやかんや's report](https://note.com/ai_nanyakanya/n/n7b13877259b8)
and the [CC Sidecar fork by naruo4](https://github.com/naruo4/cc-sidecar), reviewed at
`1820988a054e4b2108ec28fa7956d124d24f1807`.
Thank you for documenting the failure and the usefulness of replaying the
caption request used by YouTube's player.

Transcript Sidecar implements an on-demand Resource Timing recovery route.
It does not import CC Sidecar's background webRequest observer or diagnostic
exports, and does not add a webRequest permission. The new route checks the
current video's identity, playability, and selected caption-track identity
before and after fetching a matching recent request. Signed request URLs are
not returned from the page helper, persisted, or included in diagnostics.

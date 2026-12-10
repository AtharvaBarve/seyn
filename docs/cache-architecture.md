# Cache behavior

Seyn keeps the existing filesystem cache. It does not introduce a cache database,
local streaming server, range cache, or persistent storage for temporary remote
playback URLs.

Online playback checks the validated completed audio path before resolving an
online provider source. Valid audio cache entries are regular files inside the
application cache directory with a non-empty supported audio signature. Invalid
final entries are removed so a provider can atomically replace them. Provider
temporary files use the known `.part` or `.part.mp3` patterns and are cleaned on
startup only when older than 24 hours.

The default cache limit is 1 GiB. It can be overridden for engineering/testing
with `SEYN_CACHE_MAX_BYTES`; no settings UI is added in this phase. When the
limit is exceeded, eligible `.mp3` and `.jpg` entries are removed in oldest
modification-time order. This is an age-based filesystem eviction policy, not
true LRU, because Seyn does not maintain access timestamps. Protected current,
liked, playlist and active-preparation paths are not evicted. If protected
content alone exceeds the limit, the service reports `overLimit` and leaves it
intact.

Direct provider URLs remain temporary playback sources. They are not written to
the persistent cache by this phase, and provider permissions still govern any
complete-file fallback.

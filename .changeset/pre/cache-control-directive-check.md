---
'@apollo/server': major
---

In order to use the cache control plugin, you must add a definition of the `@cacheControl` directive to your schema. The `scope` argument in the suggested directive definition used to be optional; the cache control plugin interprets an unspecified `scope` as `PUBLIC`. This default turns out to be surprising.

In Apollo Server 6, we now suggest that you define the `scope` argument as required (`scope: CacheControlScope!`). By default, the cache control plugin (which is installed by default) will throw an error on startup if your schema defines a `@cacheControl` directive which does not match the suggested definition, including a non-null `scope`. You can disable this validation by installing `ApolloServerPluginCacheControl({ validateDirectiveDefinition: false })` in your server's `plugins` array.

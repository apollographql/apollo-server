---
'@apollo/server': patch
---

Fix a socket leak in `ApolloServerPluginDrainHttpServer` (#8222). The plugin tracks each connection's in-flight request count in a `Map` and removes the entry when the socket closes; a response whose `'finish'` event fired after its socket had already closed re-inserted the closed socket into that `Map`, where nothing ever removed it. The plugin no longer updates the `Map` for a socket it isn't tracking. Thanks to @kdjun99 for the diagnosis and the heap-snapshot evidence.

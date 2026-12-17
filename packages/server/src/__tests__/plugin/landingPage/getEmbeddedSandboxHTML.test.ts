import { DEFAULT_EMBEDDED_SANDBOX_VERSION } from '../../../plugin/landingPage/default/index.js';
import { getEmbeddedSandboxHTML } from '../../../plugin/landingPage/default/getEmbeddedHTML.js';
import type { ApolloServerPluginEmbeddedLandingPageLocalDefaultOptions } from '../../../plugin/landingPage/default/types.js';
import { describe, it, expect } from 'vitest';

const cdnVersion = DEFAULT_EMBEDDED_SANDBOX_VERSION;
const apolloServerVersion = '@apollo/server@4.0.0';

describe('Landing Page Config HTML', () => {
  it('for embedded sandbox with document, variables and headers provided', () => {
    const config: ApolloServerPluginEmbeddedLandingPageLocalDefaultOptions = {
      includeCookies: true,
      document: 'query Test { id }',
      variables: {
        option: {
          a: 'val',
          b: 1,
          c: true,
        },
      },
      headers: { authorization: 'true' },
      embed: true,
    };
    expect(
      getEmbeddedSandboxHTML(cdnVersion, config, apolloServerVersion, 'nonce'),
    ).toMatchInlineSnapshot(`
      "
      <div class="fallback">
        <h1>Welcome to Apollo Server</h1>
        <p>Apollo Sandbox cannot be loaded; it appears that you might be offline.</p>
      </div>
      <style nonce=nonce>
        iframe {
          background-color: white;
          height: 100%;
          width: 100%;
          border: none;
        }
        #embeddableSandbox {
          width: 100vw;
          height: 100vh;
          position: absolute;
          top: 0;
        }
      </style>
      <div id="embeddableSandbox"></div>
      <script nonce="nonce" src="https://embeddable-sandbox.cdn.apollographql.com/v2/embeddable-sandbox.umd.production.min.js?runtime=%40apollo%2Fserver%404.0.0"></script>
      <script nonce="nonce">
        var initialEndpoint = window.location.href;
        var embeddedSandboxConfig = {"target":"#embeddableSandbox","initialState":{"document":"query Test { id }","variables":{"option":{"a":"val","b":1,"c":true}},"headers":{"authorization":"true"},"includeCookies":true},"hideCookieToggle":false,"endpointIsEditable":false,"runtime":"@apollo/server@4.0.0","runTelemetry":true,"allowDynamicStyles":false};
        new window.EmbeddedSandbox(
          {
            ...embeddedSandboxConfig,
            initialEndpoint,
          }
        );
      </script>
      "
    `);
  });

  it('for embedded sandbox with only headers provided', () => {
    const config: ApolloServerPluginEmbeddedLandingPageLocalDefaultOptions = {
      includeCookies: true,
      headers: { authorization: 'true' },
      embed: true,
    };
    expect(
      getEmbeddedSandboxHTML(cdnVersion, config, apolloServerVersion, 'nonce'),
    ).toMatchInlineSnapshot(`
      "
      <div class="fallback">
        <h1>Welcome to Apollo Server</h1>
        <p>Apollo Sandbox cannot be loaded; it appears that you might be offline.</p>
      </div>
      <style nonce=nonce>
        iframe {
          background-color: white;
          height: 100%;
          width: 100%;
          border: none;
        }
        #embeddableSandbox {
          width: 100vw;
          height: 100vh;
          position: absolute;
          top: 0;
        }
      </style>
      <div id="embeddableSandbox"></div>
      <script nonce="nonce" src="https://embeddable-sandbox.cdn.apollographql.com/v2/embeddable-sandbox.umd.production.min.js?runtime=%40apollo%2Fserver%404.0.0"></script>
      <script nonce="nonce">
        var initialEndpoint = window.location.href;
        var embeddedSandboxConfig = {"target":"#embeddableSandbox","initialState":{"headers":{"authorization":"true"},"includeCookies":true},"hideCookieToggle":false,"endpointIsEditable":false,"runtime":"@apollo/server@4.0.0","runTelemetry":true,"allowDynamicStyles":false};
        new window.EmbeddedSandbox(
          {
            ...embeddedSandboxConfig,
            initialEndpoint,
          }
        );
      </script>
      "
    `);
  });

  it('for embedded sandbox with all config excluded', () => {
    const config: ApolloServerPluginEmbeddedLandingPageLocalDefaultOptions = {
      embed: true,
    };
    expect(
      getEmbeddedSandboxHTML(cdnVersion, config, apolloServerVersion, 'nonce'),
    ).toMatchInlineSnapshot(`
      "
      <div class="fallback">
        <h1>Welcome to Apollo Server</h1>
        <p>Apollo Sandbox cannot be loaded; it appears that you might be offline.</p>
      </div>
      <style nonce=nonce>
        iframe {
          background-color: white;
          height: 100%;
          width: 100%;
          border: none;
        }
        #embeddableSandbox {
          width: 100vw;
          height: 100vh;
          position: absolute;
          top: 0;
        }
      </style>
      <div id="embeddableSandbox"></div>
      <script nonce="nonce" src="https://embeddable-sandbox.cdn.apollographql.com/v2/embeddable-sandbox.umd.production.min.js?runtime=%40apollo%2Fserver%404.0.0"></script>
      <script nonce="nonce">
        var initialEndpoint = window.location.href;
        var embeddedSandboxConfig = {"target":"#embeddableSandbox","initialState":{},"hideCookieToggle":false,"endpointIsEditable":false,"runtime":"@apollo/server@4.0.0","runTelemetry":true,"allowDynamicStyles":false};
        new window.EmbeddedSandbox(
          {
            ...embeddedSandboxConfig,
            initialEndpoint,
          }
        );
      </script>
      "
    `);
  });

  it('for embedded sandbox with operationId & collectionId provided', () => {
    const config: ApolloServerPluginEmbeddedLandingPageLocalDefaultOptions = {
      collectionId: '12345',
      operationId: 'abcdef',
      embed: true,
    };
    expect(
      getEmbeddedSandboxHTML(cdnVersion, config, apolloServerVersion, 'nonce'),
    ).toMatchInlineSnapshot(`
      "
      <div class="fallback">
        <h1>Welcome to Apollo Server</h1>
        <p>Apollo Sandbox cannot be loaded; it appears that you might be offline.</p>
      </div>
      <style nonce=nonce>
        iframe {
          background-color: white;
          height: 100%;
          width: 100%;
          border: none;
        }
        #embeddableSandbox {
          width: 100vw;
          height: 100vh;
          position: absolute;
          top: 0;
        }
      </style>
      <div id="embeddableSandbox"></div>
      <script nonce="nonce" src="https://embeddable-sandbox.cdn.apollographql.com/v2/embeddable-sandbox.umd.production.min.js?runtime=%40apollo%2Fserver%404.0.0"></script>
      <script nonce="nonce">
        var initialEndpoint = window.location.href;
        var embeddedSandboxConfig = {"target":"#embeddableSandbox","initialState":{"collectionId":"12345","operationId":"abcdef"},"hideCookieToggle":false,"endpointIsEditable":false,"runtime":"@apollo/server@4.0.0","runTelemetry":true,"allowDynamicStyles":false};
        new window.EmbeddedSandbox(
          {
            ...embeddedSandboxConfig,
            initialEndpoint,
          }
        );
      </script>
      "
    `);
  });

  it('for embedded sandbox with endpointIsEditable, pollForSchemaUpdates, sharedHeaders provided', () => {
    const config: ApolloServerPluginEmbeddedLandingPageLocalDefaultOptions = {
      includeCookies: false,
      embed: {
        endpointIsEditable: true,
        initialState: {
          pollForSchemaUpdates: false,
          sharedHeaders: { SharedHeaderKey: 'SharedHeaderValue' },
        },
      },
    };
    expect(
      getEmbeddedSandboxHTML(cdnVersion, config, apolloServerVersion, 'nonce'),
    ).toMatchInlineSnapshot(`
      "
      <div class="fallback">
        <h1>Welcome to Apollo Server</h1>
        <p>Apollo Sandbox cannot be loaded; it appears that you might be offline.</p>
      </div>
      <style nonce=nonce>
        iframe {
          background-color: white;
          height: 100%;
          width: 100%;
          border: none;
        }
        #embeddableSandbox {
          width: 100vw;
          height: 100vh;
          position: absolute;
          top: 0;
        }
      </style>
      <div id="embeddableSandbox"></div>
      <script nonce="nonce" src="https://embeddable-sandbox.cdn.apollographql.com/v2/embeddable-sandbox.umd.production.min.js?runtime=%40apollo%2Fserver%404.0.0"></script>
      <script nonce="nonce">
        var initialEndpoint = window.location.href;
        var embeddedSandboxConfig = {"target":"#embeddableSandbox","initialState":{"includeCookies":false,"pollForSchemaUpdates":false,"sharedHeaders":{"SharedHeaderKey":"SharedHeaderValue"}},"hideCookieToggle":false,"endpointIsEditable":true,"runtime":"@apollo/server@4.0.0","runTelemetry":true,"allowDynamicStyles":false};
        new window.EmbeddedSandbox(
          {
            ...embeddedSandboxConfig,
            initialEndpoint,
          }
        );
      </script>
      "
    `);
  });

  it("escapes every <, >, & and ' in the config, not just the first", () => {
    const html = getEmbeddedSandboxHTML(
      cdnVersion,
      {
        document: "query Q { a } # <b> & 'x' </script> <i>",
        headers: { 'x-a': '<1>', 'x-b': '<2>' },
        embed: true,
      },
      apolloServerVersion,
      'nonce',
    );
    expect(html).toContain(
      '\\u003cb\\u003e \\u0026 \\u0027x\\u0027 \\u003c/script\\u003e \\u003ci\\u003e',
    );
    expect(html).toContain('\\u003c1\\u003e');
    expect(html).toContain('\\u003c2\\u003e');
    expect(html).not.toContain('</script> <i>');
    expect(html).not.toContain('<1>');
  });
});

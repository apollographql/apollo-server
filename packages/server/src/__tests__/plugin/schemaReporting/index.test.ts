import { ApolloServer } from '../../..';
import { ApolloServerPluginUsageReportingDisabled } from '../../../plugin/disabled';
import { ApolloServerPluginSchemaReporting } from '../../../plugin/schemaReporting';
import { describe, it, expect } from 'vitest';

describe('end-to-end', () => {
  it('fails for unparsable overrideReportedSchema', async () => {
    await expect(
      new ApolloServer({
        typeDefs: 'type Query { foo: Int }',
        apollo: { key: 'foo', graphRef: 'bar' },
        plugins: [
          ApolloServerPluginUsageReportingDisabled(),
          ApolloServerPluginSchemaReporting({
            overrideReportedSchema: 'type Query {',
          }),
        ],
      }).start(),
    ).rejects.toThrowErrorMatchingInlineSnapshot(
      `[Error: The schema provided to overrideReportedSchema failed to parse or validate: Syntax Error: Expected Name, found <EOF>.]`,
    );
  });

  it('fails for invalid overrideReportedSchema', async () => {
    await expect(
      new ApolloServer({
        typeDefs: 'type Query { foo: Int }',
        apollo: { key: 'foo', graphRef: 'bar' },
        plugins: [
          ApolloServerPluginUsageReportingDisabled(),
          ApolloServerPluginSchemaReporting({
            overrideReportedSchema: 'type Query',
          }),
        ],
      }).start(),
    ).rejects.toThrowErrorMatchingInlineSnapshot(
      `[Error: The schema provided to overrideReportedSchema failed to parse or validate: Type Query must define one or more fields.]`,
    );
  });
});

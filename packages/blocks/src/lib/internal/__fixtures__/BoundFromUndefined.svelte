<script lang="ts">
  // Test-only: every component whose bound variable may start as `undefined`,
  // bound the way an app does it. `read` hands the variables to the test.
  import ReasoningDisclosure from '#lib/components/Chat/ReasoningDisclosure/ReasoningDisclosure.svelte';
  import ToolCallCard from '#lib/components/Chat/ToolCallCard/ToolCallCard.svelte';
  import Planner from '#lib/components/Planner/Planner.svelte';
  import ResourceTimeline from '#lib/components/ResourceTimeline/ResourceTimeline.svelte';
  import {
    Accordion,
    AccordionItem,
    Collapsible,
    JourneyTimeline,
    Tab,
    TabItem,
    TabPanel
  } from '#lib/primitives/index.js';

  export interface Bound {
    tab: string | undefined;
    single: string | string[] | undefined;
    multiple: string | string[] | undefined;
    collapsible: boolean | undefined;
    tool: boolean | undefined;
    reasoning: boolean | undefined;
    focus: string | undefined;
    planner: Date | undefined;
    timeline: Date | undefined;
  }

  let { read }: { read: (bound: Bound) => void } = $props();

  const bound = $state<Bound>({
    tab: undefined,
    single: undefined,
    multiple: undefined,
    collapsible: undefined,
    tool: undefined,
    reasoning: undefined,
    focus: undefined,
    planner: undefined,
    timeline: undefined
  });
  // svelte-ignore state_referenced_locally
  read(bound);
</script>

<Tab bind:value={bound.tab}>
  {#snippet tabs()}
    <TabItem value="a">Tab A</TabItem>
    <TabItem value="b">Tab B</TabItem>
  {/snippet}
  {#snippet panels()}
    <TabPanel value="a" transition={false}>Panel A</TabPanel>
    <TabPanel value="b" transition={false}>Panel B</TabPanel>
  {/snippet}
</Tab>

<Accordion bind:value={bound.single} defaultValue="two">
  <AccordionItem value="one" title="Single one">One</AccordionItem>
  <AccordionItem value="two" title="Single two">Two</AccordionItem>
</Accordion>

<Accordion type="multiple" bind:value={bound.multiple}>
  <AccordionItem value="one" title="Multiple one">One</AccordionItem>
  <AccordionItem value="two" title="Multiple two">Two</AccordionItem>
</Accordion>

<Collapsible title="Collapsible" bind:open={bound.collapsible}>Text</Collapsible>

<ToolCallCard
  toolCall={{ type: 'tool-call', id: 't', name: 'lookup', state: 'complete', input: {} }}
  bind:open={bound.tool}
/>

<ReasoningDisclosure
  reasoning={{ type: 'reasoning', text: 'Because' }}
  reasoningLabel="Reasoning"
  bind:open={bound.reasoning}
/>

<JourneyTimeline
  items={[
    { id: 'door', title: 'Door', status: 'complete' },
    { id: 'depot', title: 'Depot', status: 'pending' }
  ]}
  bind:focusId={bound.focus}
>
  {#snippet node(item)}{item.title} detail{/snippet}
</JourneyTimeline>

<div data-testid="planner">
  <Planner view="week" items={[]} getDate={() => new Date()} bind:value={bound.planner} />
</div>
<div data-testid="timeline">
  <ResourceTimeline
    resources={[{ id: 'r', label: 'Room' }]}
    items={[]}
    getResourceId={() => 'r'}
    getRange={() => ({ start: new Date(), end: new Date() })}
    bind:value={bound.timeline}
  />
</div>

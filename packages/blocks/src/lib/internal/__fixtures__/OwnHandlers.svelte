<script lang="ts">
  // Test-only: native handlers an app puts on a component that listens to the
  // same event itself. `heard` collects who was called, app and component alike.
  import {
    Avatar,
    Badge,
    RadioGroup,
    RadioItem,
    SegmentGroup,
    SegmentItem,
    Tab,
    TabItem,
    TabPanel,
    Toggle
  } from '#lib/primitives/index.js';

  let { heard }: { heard: string[] } = $props();
  const note = (what: string) => () => {
    heard.push(what);
  };
</script>

<Tab defaultValue="a" onValueChange={note('tab: value')}>
  {#snippet tabs()}
    <TabItem value="a">Tab A</TabItem>
    <TabItem value="b" onclick={note('tab: click')} aria-selected="false" tabindex={-1}
      >Tab B</TabItem
    >
    <TabItem value="c" aria-controls="own-panel">Tab C</TabItem>
  {/snippet}
  {#snippet panels()}
    <TabPanel value="a" transition={false} aria-labelledby="elsewhere" tabindex={-1}
      >Panel A</TabPanel
    >
  {/snippet}
</Tab>

<SegmentGroup value="day" ariaLabel="Span" onValueChange={note('segment: value')}>
  <SegmentItem value="day">Day</SegmentItem>
  <SegmentItem value="week" onclick={note('segment: click')} aria-checked="false">Week</SegmentItem>
</SegmentGroup>

<RadioGroup
  label="Plan"
  value="free"
  onValueChange={note('radio: value')}
  onkeydown={note('radio: key')}
>
  <RadioItem value="free" label="Free" />
  <RadioItem value="pro" label="Pro" onchange={note('radio: change')} />
</RadioGroup>

<Toggle label="News" onCheckedChange={note('toggle: value')} onchange={note('toggle: change')} />

<Badge onclick={note('badge: activate')} onkeydown={note('badge: key')}>Open</Badge>
<Avatar name="Ada Byron" onclick={note('avatar: activate')} onkeydown={note('avatar: key')} />

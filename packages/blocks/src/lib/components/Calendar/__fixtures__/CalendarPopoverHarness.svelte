<!-- A composed calendar whose popover lists events of its own, for Calendar.repeatedIds.svelte.test.ts. -->
<script lang="ts">
  import Calendar from '../Calendar.svelte';
  import CalendarEventPopover from '../CalendarEventPopover.svelte';
  import type { CalendarEvent } from '../calendar.types';

  let { events, listed }: { events: CalendarEvent[]; listed: CalendarEvent[] } = $props();
</script>

<Calendar {events}>
  <CalendarEventPopover events={listed} />
</Calendar>

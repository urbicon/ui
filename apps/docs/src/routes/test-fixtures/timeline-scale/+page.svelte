<script lang="ts">
  // Playwright fixture for e2e/timeline-scale.spec.ts. Not part of the docs nav.
  //   ?view=month   August 2026, whose last week is the 31st alone
  //   ?locale=fr    the language of the axis
  //   ?rtl          right to left
  //   ?crowded      200 marks on 20 lanes instead of the three entries
  //   ?line=…       another label for the reference line
  //   ?rows=2       `maxRowsPerLane`
  import { Button, ResourceTimeline } from '@urbicon-ui/blocks';
  import { page } from '$app/state';

  const params = $derived(page.url.searchParams);
  const view = $derived(params.get('view') === 'month' ? 'month' : 'year');
  const long = 'Replacement of all the windows on the street side, with a scaffold';
  let windows = $state(long);
  const entries = $derived([
    { id: 'lease', lane: 'a', name: 'Lease', from: '2026-05-01', to: '2026-12-31' },
    { id: 'survey', lane: 'a', name: 'Survey', from: '2026-04-02', to: '2026-04-02' },
    { id: 'windows', lane: 'a', name: windows, from: '2026-08-03', to: '2026-08-03' }
  ]);
  const crowd = Array.from({ length: 200 }, (_, i) => {
    const day = `2026-${String((i % 10) + 1).padStart(2, '0')}-${String((i % 27) + 1).padStart(2, '0')}`;
    return { id: `${i}`, lane: `${i % 20}`, name: `Appointment ${i}`, from: day, to: day };
  });
</script>

<div class="p-4" data-testid="stage" dir={params.has('rtl') ? 'rtl' : undefined}>
  <ResourceTimeline
    {view}
    value={new Date(2026, 7, 1)}
    locale={params.get('locale') ?? 'en'}
    highlightToday={false}
    resources={params.has('crowded')
      ? Array.from({ length: 20 }, (_, i) => ({ id: `${i}`, label: `Apartment ${i}` }))
      : [{ id: 'a', label: 'Apartment 1' }]}
    items={params.has('crowded') ? crowd : entries}
    referenceLines={[{ date: '2026-08-20', label: params.get('line') ?? 'Notice by' }]}
    getResourceId={(entry) => entry.lane}
    getRange={(entry) => ({ start: entry.from, end: entry.to })}
    getLabel={(entry) => entry.name}
    maxRowsPerLane={params.has('rows') ? Number(params.get('rows')) : undefined}
    onItemClick={() => {}}
  />
  <Button class="mt-4" onclick={() => (windows = 'Windows')}>Rename</Button>
</div>

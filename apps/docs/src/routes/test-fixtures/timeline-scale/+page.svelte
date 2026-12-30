<script lang="ts">
  // Playwright fixture for e2e/timeline-scale.spec.ts. Not part of the docs nav.
  //   ?view=month  August 2026, whose last week is the 31st alone
  //   ?rtl         right to left
  import { ResourceTimeline } from '@urbicon-ui/blocks';
  import { page } from '$app/state';

  const view = $derived(page.url.searchParams.get('view') === 'month' ? 'month' : 'year');
  const long = 'Replacement of all the windows on the street side, with a scaffold';
  const entries = [
    { id: 'lease', name: 'Lease', from: '2026-05-01', to: '2026-12-31' },
    { id: 'survey', name: 'Survey', from: '2026-04-02', to: '2026-04-02' },
    { id: 'windows', name: long, from: '2026-08-03', to: '2026-08-03' }
  ];
</script>

<div class="p-4" data-testid="stage" dir={page.url.searchParams.has('rtl') ? 'rtl' : undefined}>
  <ResourceTimeline
    {view}
    value={new Date(2026, 7, 1)}
    highlightToday={false}
    resources={[{ id: 'a', label: 'Apartment 1' }]}
    items={entries}
    referenceLines={[{ date: '2026-08-20', label: 'Notice by' }]}
    getResourceId={() => 'a'}
    getRange={(entry) => ({ start: entry.from, end: entry.to })}
    getLabel={(entry) => entry.name}
    onItemClick={() => {}}
  />
</div>

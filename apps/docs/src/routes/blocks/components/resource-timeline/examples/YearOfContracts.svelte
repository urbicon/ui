<script lang="ts">
  import { ResourceTimeline } from '@urbicon-ui/blocks';

  const units = [
    { id: 'a1', label: 'Apartment 1', description: '68 m²' },
    { id: 'a2', label: 'Apartment 2', description: '54 m²' },
    { id: 'shop', label: 'Shop', description: '120 m²' }
  ];

  const entries = [
    { id: 1, unit: 'a1', name: 'Marlow', kind: 'contract', from: '2024-05-01', to: '2026-03-31' },
    { id: 2, unit: 'a1', name: 'Handover', kind: 'event', from: '2026-04-02', to: '2026-04-02' },
    { id: 3, unit: 'a1', name: 'Osei', kind: 'contract', from: '2026-05-01', to: '2028-04-30' },
    { id: 4, unit: 'a2', name: 'Brandt', kind: 'contract', from: '2023-01-01', to: '2027-12-31' },
    {
      id: 5,
      unit: 'a2',
      name: 'Boiler check',
      kind: 'event',
      from: '2026-09-15',
      to: '2026-09-15'
    },
    { id: 6, unit: 'a2', name: 'New windows', kind: 'event', from: '2026-10-05', to: '2026-10-09' },
    {
      id: 7,
      unit: 'shop',
      name: 'Bakery Lind',
      kind: 'contract',
      from: '2026-07-01',
      to: '2031-06-30'
    }
  ];

  let opened = $state('');
</script>

<div class="w-full">
  <ResourceTimeline
    view="year"
    value={new Date(2026, 0, 1)}
    resources={units}
    items={entries}
    categories={[
      { id: 'contract', label: 'Contract', color: 'oklch(0.55 0.12 250)' },
      { id: 'event', label: 'Appointment', color: 'oklch(0.65 0.16 50)' }
    ]}
    referenceLines={[{ date: '2026-09-30', label: 'Notice by', color: 'var(--color-danger)' }]}
    getResourceId={(entry) => entry.unit}
    getRange={(entry) => ({ start: entry.from, end: entry.to })}
    getCategoryId={(entry) => entry.kind}
    getLabel={(entry) => entry.name}
    onItemClick={(entry) => (opened = entry.name)}
  />

  <p class="text-text-secondary mt-3 text-sm" aria-live="polite">
    {opened ? `Opened: ${opened}` : 'Pick an entry.'}
  </p>
</div>

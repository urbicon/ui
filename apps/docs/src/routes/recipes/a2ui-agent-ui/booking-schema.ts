import type { A2uiDataSchema } from '@urbicon-ui/blocks';

/**
 * The form state a booking surface may hold, by JSON Pointer. The system prompt lists
 * these fields for the agent, and A2UIView reports a write that does not fit them.
 */
export const BOOKING_SCHEMA: A2uiDataSchema = {
  '/house': { type: 'array', description: 'The ids of the houses to look in' },
  '/date': { type: 'string', format: 'date', description: 'The day of the check-in' },
  '/options': { type: 'array', description: 'The free rooms, as { label, value }' },
  '/room': { type: 'string', description: 'The value of the chosen room' }
};

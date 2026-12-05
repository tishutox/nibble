import { z } from 'zod'

export const productNameSchema = z.object({
  name: z.string().trim().min(2, 'Enter at least 2 characters.').max(120, 'Use 120 characters or fewer.'),
})

'use server';
/**
 * @fileOverview Property recommendations, backed by the deterministic
 * ranking engine (src/lib/ranking.ts).
 *
 * Earlier versions of this flow returned a fixed slice of the dataset and
 * labelled it "AI recommendations". That was not defensible: the flow now
 * runs the published ranking pipeline — hard constraints, then the weighted
 * score (budget fit, distance decay, amenity overlap, Bayesian rating,
 * verified boost) — against a default student profile, and returns the top
 * results with their real scores. The flow remains a Genkit flow so it can
 * be inspected in the Genkit developer UI like the semantic-search flow.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';
import { mockProperties } from '@/lib/mock-data';
import { rankProperties } from '@/lib/ranking';

const RecommendationInputSchema = z.object({
  budgetMax: z.number().optional().describe('Budget ceiling in INR per month.'),
  preferredAmenities: z.array(z.string()).optional().describe('Amenities the student cares about.'),
});
export type RecommendationInput = z.infer<typeof RecommendationInputSchema>;

const RecommendationOutputSchema = z.array(
  z.object({
    id: z.string(),
    title: z.string(),
    description: z.string(),
    amenities: z.array(z.string()),
    price: z.number(),
    location: z.string(),
    photoDataUri: z.string(),
    matchScore: z.number().describe('Deterministic ranking score, 0-100.'),
  }),
);
export type RecommendationOutput = z.infer<typeof RecommendationOutputSchema>;

export async function getRecommendations(input?: RecommendationInput): Promise<RecommendationOutput> {
  return recommendPropertiesFlow(input ?? {});
}

const recommendPropertiesFlow = ai.defineFlow(
  {
    name: 'recommendPropertiesFlow',
    inputSchema: RecommendationInputSchema,
    outputSchema: RecommendationOutputSchema,
  },
  async input => {
    const ranked = rankProperties(mockProperties, {
      budgetMax: input.budgetMax ?? 12000,
      preferredAmenities: input.preferredAmenities ?? ['wifi', 'food', 'study desk', 'power backup'],
    }).slice(0, 8);

    return ranked.map(r => ({
      id: r.property.id,
      title: r.property.title,
      description: r.property.description,
      amenities: r.property.amenities,
      price: r.property.price,
      location: r.property.location.address,
      photoDataUri: r.property.photos[0],
      matchScore: Math.round(r.score * 100),
    }));
  },
);

import dayTravelTimeService from '../services/dayTravelTime.service';
import { travelTimesBodySchema } from '../types/dayTravelTime.types';
import { createCrudController } from '../prisma/crudHelpers';
import { parseId } from '../http/parseId';

export const dayTravelTimeController = createCrudController({
  service: dayTravelTimeService,
  handlers: {
    getTravelTimes: {
      method: 'getTravelTimes',
      bodySchema: travelTimesBodySchema,
      buildArgs: (userId, req, body) => [userId, parseId(req.params.tripId, 'tripId'), body],
    },
  },
});

import tripCitiesService from '../services/tripCities.service';
import { createCrudController } from '../prisma/crudHelpers';
import { parseId } from '../http/parseId';

export const tripCitiesController = createCrudController({
  service: tripCitiesService,
  handlers: {
    getTripCities: {
      method: 'getTripCities',
      buildArgs: (userId, req) => [userId, parseId(req.params.tripId, 'tripId')],
    },
  },
});

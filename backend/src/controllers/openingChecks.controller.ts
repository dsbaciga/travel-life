import openingChecksService from '../services/openingChecks.service';
import { createCrudController } from '../prisma/crudHelpers';
import { parseId } from '../http/parseId';

export const openingChecksController = createCrudController({
  service: openingChecksService,
  handlers: {
    getTripOpeningChecks: {
      method: 'getTripOpeningChecks',
      buildArgs: (userId, req) => [userId, parseId(req.params.tripId, 'tripId')],
    },
  },
});

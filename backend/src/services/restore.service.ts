import prisma from '../config/database';
import { Prisma } from '@prisma/client';
import { BackupData, RestoreOptions, isStoredUploadPath } from '../types/backup.types';
import { AppError } from '../errors/errors';
import { validateUrlNotInternal } from '../security/urlValidation';
import logger from '../config/logger';
import { updateUserIntegrations, updateUserPreferences, type UserIntegrationsInput } from './_shared/userSettings';
import { ReceiptRestorer, deleteReceiptFiles } from './expenseReceipt.service';
import { deriveLocationCountryCode, deriveCountryCodeFromName } from './_shared/countryCodes';
import { deriveLocationCity } from './_shared/cityFromAddress';
import { ensureOwnerCompanionId, findOwnerCompanionId } from './_shared/ownerCompanion';
import { BOOKING_EXPENSE_FK, buildBookingCostCreate, type BookingKind } from './_shared/bookingCost';

type TransactionClient = Omit<typeof prisma, '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'>;

/**
 * Statistics returned after a restore operation
 */
interface RestoreStats {
  tripsImported: number;
  locationsImported: number;
  photosImported: number;
  activitiesImported: number;
  transportationImported: number;
  lodgingImported: number;
  journalEntriesImported: number;
  tagsImported: number;
  companionsImported: number;
  travelDocumentsImported: number;
  loyaltyProgramsImported: number;
  tripLanguagesImported: number;
  savedLinksImported: number;
  customItemsImported: number;
  /** Expense receipts re-attached, and ones left off because their file was missing or unusable. */
  receiptsRestored: number;
  receiptsNotRestored: number;
}

/**
 * Supported backup versions that can be restored
 * v1.0.0 - Original backup format
 * v1.1.0 - Added travelDocuments and tripLanguages
 * v1.2.0 - Added tripTypes and tripSeries
 * v1.3.0 - Removed plaintext secrets (API keys, SMTP password) from exports
 * v1.4.0 - Added savedLinks
 * v1.5.0 - Added customItems and customItemTypes
 * v1.6.0 - Added expenses, emergencyInfo, unfiledSavedLinks, companion medical fields,
 *          trip budget/countryCode/archived/excludeFromAutoShare, user preferences,
 *          activity dietaryTags, and FX snapshots on costed items
 * v1.7.0 - Activities and lodging carry locationId (the place is a direct FK). Older backups
 *          express it as an ACTIVITY/LODGING <-> LOCATION entity link; restore promotes it to
 *          the FK (OCCURRED_AT first, then file order) and drops that link, exactly as the
 *          20261120000000 migration does for existing rows.
 * v1.8.0 - Locations carry countryCode and travel documents issuingCountryCode (ISO alpha-2).
 *          Older backups have neither; restore derives them from the address / country name,
 *          the same rule as the 20261121000000 migration and the live create paths.
 * v1.9.0 - A booking's cost is a trip expense row (migration 20261123000000). Bookings still carry
 *          `cost`, `currency` and the FX snapshot, and an expense that is a booking's cost carries
 *          `booking: { type, id }`. Restore creates exactly one cost row per booking: from the
 *          booking's own fields, which the linked expense (payer, splits, receipt) then updates.
 *          Files up to 1.8.0 have the cost on the booking only and restore into the same shape.
 * v1.10.0 - Trips carry settlement payments.
 * v1.11.0 - "Places by city": locations carry `city`, photos and journal entries carry `locationId`
 *          and journal entries export their `id`. Older files express a photo's place as a
 *          PHOTO <-> LOCATION entity link; restore promotes one per photo (TAKEN_AT first, then
 *          file order) to the FK and drops only that link, as the 20261130000000 migration does.
 * v1.12.0 - Trips carry `defaultCurrency`. Older files simply have none.
 */
const SUPPORTED_BACKUP_VERSIONS = ['1.0.0', '1.1.0', '1.2.0', '1.3.0', '1.4.0', '1.5.0', '1.6.0', '1.7.0', '1.8.0', '1.9.0', '1.10.0', '1.11.0', '1.12.0'];

/**
 * Second layer of defence for file paths coming out of an uploaded backup.
 *
 * BackupDataSchema already rejects anything that is not a server-generated
 * `/uploads/<subdir>/<filename>` value, so malformed paths should never arrive
 * here. This function still re-checks shape (in case the schema is loosened or
 * bypassed), enforces that the subdirectory belongs to the target field (so a
 * photo cannot claim a cover or avatar path), and drops any path owned by
 * another user in the database. Non-conforming values are nulled out and logged
 * rather than throwing, so one bad row cannot abort an otherwise valid restore.
 */
function sanitizeStoredPath(
  value: string | null | undefined,
  userId: number,
  field: string,
  allowedSubdirs: readonly string[],
  foreignPaths: ReadonlySet<string>
): string | null {
  if (value == null) return null;
  if (!isStoredUploadPath(value)) {
    logger.warn('Restore: dropped file path that is not a server-generated upload path', {
      userId,
      field,
    });
    return null;
  }

  const subdir = value.slice('/uploads/'.length).split('/')[0];
  if (!allowedSubdirs.includes(subdir)) {
    logger.warn('Restore: dropped file path with disallowed upload subdirectory', {
      userId,
      field,
      subdir,
    });
    return null;
  }

  if (foreignPaths.has(value)) {
    logger.warn('Restore: dropped file path owned by another user', {
      userId,
      field,
    });
    return null;
  }

  return value;
}

/**
 * Restore user data from a backup
 */
export async function restoreFromBackup(
  userId: number,
  backupData: BackupData,
  options: RestoreOptions = { clearExistingData: true, importPhotos: true }
): Promise<{ success: boolean; message: string; stats: RestoreStats }> {
  // Validate backup version - support older versions for backward compatibility
  if (!SUPPORTED_BACKUP_VERSIONS.includes(backupData.version)) {
    throw new AppError(
      `Incompatible backup version. Supported versions: ${SUPPORTED_BACKUP_VERSIONS.join(', ')}, got ${backupData.version}`,
      400
    );
  }

  const stats = {
    tripsImported: 0,
    locationsImported: 0,
    photosImported: 0,
    activitiesImported: 0,
    transportationImported: 0,
    lodgingImported: 0,
    journalEntriesImported: 0,
    tagsImported: 0,
    companionsImported: 0,
    travelDocumentsImported: 0,
    loyaltyProgramsImported: 0,
    tripLanguagesImported: 0,
    savedLinksImported: 0,
    customItemsImported: 0,
    receiptsRestored: 0,
    receiptsNotRestored: 0,
  };

  // Receipt files of the expenses a replace-mode restore deletes; removed after commit.
  const oldReceiptPaths = options.clearExistingData
    ? (
        await prisma.tripExpense.findMany({
          where: { trip: { userId }, receiptPath: { not: null } },
          select: { receiptPath: true },
        })
      ).map((row) => row.receiptPath)
    : [];
  const receiptRef: { current: ReceiptRestorer | null } = { current: null };

  try {
    // Use a transaction to ensure atomicity
    await prisma.$transaction(
      async (tx) => {
        const receipts = new ReceiptRestorer(userId, tx);
        receiptRef.current = receipts;
        // Step 1: Clear existing data if requested
        if (options.clearExistingData) {
          await clearUserData(userId, tx);
        }

        // Collect candidate upload paths from the backup and check whether any
        // are already owned by another user in the database, so a tampered or
        // cross-account backup cannot claim or unlink another user's files.
        const foreignPaths = new Set<string>();
        const photoPathCandidates = new Set<string>();
        const coverPathCandidates = new Set<string>();
        const avatarPathCandidates = new Set<string>();

        for (const companion of backupData.companions) {
          if (isStoredUploadPath(companion.avatarUrl)) {
            avatarPathCandidates.add(companion.avatarUrl);
          }
        }
        for (const tripData of backupData.trips) {
          if (isStoredUploadPath(tripData.coverImagePath)) {
            coverPathCandidates.add(tripData.coverImagePath);
          }
          if (isStoredUploadPath(tripData.coverImageThumbnailPath)) {
            coverPathCandidates.add(tripData.coverImageThumbnailPath);
          }
          if (options.importPhotos) {
            for (const photoData of tripData.photos || []) {
              if (isStoredUploadPath(photoData.localPath)) {
                photoPathCandidates.add(photoData.localPath);
              }
              if (isStoredUploadPath(photoData.thumbnailPath)) {
                photoPathCandidates.add(photoData.thumbnailPath);
              }
            }
          }
        }

        const candidatePhotoPaths = Array.from(photoPathCandidates);
        if (candidatePhotoPaths.length > 0) {
          const foreignPhotos =
            (await tx.photo.findMany({
              where: {
                trip: { userId: { not: userId } },
                OR: [
                  { localPath: { in: candidatePhotoPaths } },
                  { thumbnailPath: { in: candidatePhotoPaths } },
                ],
              },
              select: { localPath: true, thumbnailPath: true },
            })) ?? [];
          for (const row of foreignPhotos) {
            if (row.localPath) foreignPaths.add(row.localPath);
            if (row.thumbnailPath) foreignPaths.add(row.thumbnailPath);
          }
        }

        const candidateCoverPaths = Array.from(coverPathCandidates);
        if (candidateCoverPaths.length > 0) {
          const foreignTrips =
            (await tx.trip.findMany({
              where: {
                userId: { not: userId },
                OR: [
                  { coverImagePath: { in: candidateCoverPaths } },
                  { coverImageThumbnailPath: { in: candidateCoverPaths } },
                ],
              },
              select: { coverImagePath: true, coverImageThumbnailPath: true },
            })) ?? [];
          for (const row of foreignTrips) {
            if (row.coverImagePath) foreignPaths.add(row.coverImagePath);
            if (row.coverImageThumbnailPath) foreignPaths.add(row.coverImageThumbnailPath);
          }
        }

        const candidateAvatarPaths = Array.from(avatarPathCandidates);
        if (candidateAvatarPaths.length > 0) {
          const foreignCompanions =
            (await tx.travelCompanion.findMany({
              where: {
                userId: { not: userId },
                avatarUrl: { in: candidateAvatarPaths },
              },
              select: { avatarUrl: true },
            })) ?? [];
          for (const row of foreignCompanions) {
            if (row.avatarUrl) foreignPaths.add(row.avatarUrl);
          }
        }

        // Step 2: Update user settings
        // A backup with no timezone leaves the user's current one alone (and null stays
        // null). The column has no default on purpose, so never invent one here.
        const backupTimezone = backupData.user.timezone?.trim();
        // Validate Immich URL from backup to prevent SSRF
        let sanitizedImmichUrl = backupData.user.immichApiUrl;
        if (sanitizedImmichUrl) {
          try {
            await validateUrlNotInternal(sanitizedImmichUrl);
          } catch {
            sanitizedImmichUrl = null; // Reject URLs that fail SSRF validation
          }
        }

        // Validate LLM base URL from backup to prevent SSRF
        let sanitizedLlmBaseUrl = backupData.user.llmBaseUrl ?? null;
        if (sanitizedLlmBaseUrl) {
          try {
            await validateUrlNotInternal(sanitizedLlmBaseUrl);
          } catch {
            logger.warn('Restore: rejected llmBaseUrl that failed SSRF validation', {
              userId,
            });
            sanitizedLlmBaseUrl = null;
          }
        }

        // Secret fields (v1.3.0+ backups null these out by design).
        // Only overwrite the user's existing secret if the backup provides a
        // non-null plaintext value (legacy v1.0.0–v1.2.0 backups). For null/
        // missing values we leave the existing DB value untouched so a user
        // restoring a recent backup doesn't lose their currently-configured keys.
        const secretUpdates: UserIntegrationsInput = {};
        const legacySecretsPresent: string[] = [];
        if (backupData.user.immichApiKey != null) {
          // Only restore the Immich key if the URL passed SSRF validation
          if (sanitizedImmichUrl) {
            secretUpdates.immichApiKey = backupData.user.immichApiKey;
            legacySecretsPresent.push('immichApiKey');
          }
        }
        if (backupData.user.weatherApiKey != null) {
          secretUpdates.weatherApiKey = backupData.user.weatherApiKey;
          legacySecretsPresent.push('weatherApiKey');
        }
        if (backupData.user.aviationstackApiKey != null) {
          secretUpdates.aviationstackApiKey = backupData.user.aviationstackApiKey;
          legacySecretsPresent.push('aviationstackApiKey');
        }
        if (backupData.user.openrouteserviceApiKey != null) {
          secretUpdates.openrouteserviceApiKey = backupData.user.openrouteserviceApiKey;
          legacySecretsPresent.push('openrouteserviceApiKey');
        }
        if (backupData.user.llmApiKey != null) {
          secretUpdates.llmApiKey = backupData.user.llmApiKey;
          legacySecretsPresent.push('llmApiKey');
        }
        if (backupData.user.smtpPassword != null) {
          secretUpdates.smtpPassword = backupData.user.smtpPassword;
          legacySecretsPresent.push('smtpPassword');
        }
        if (legacySecretsPresent.length > 0) {
          logger.warn('Restoring plaintext secrets from legacy backup; please rotate these keys', {
            userId,
            backupVersion: backupData.version,
            fields: legacySecretsPresent,
          });
        }

        // Identity row: only the timezone lives on `users`.
        if (backupTimezone) {
          await tx.user.update({ where: { id: userId }, data: { timezone: backupTimezone }, select: { id: true } });
        }

        // Backups never carry the Google Maps API key, so 'google' providers only
        // stay if this account already has a stored key; otherwise use the defaults.
        const hasGoogleKey = !!(
          await tx.userIntegrations.findUnique({ where: { userId }, select: { googleMapsApiKey: true } })
        )?.googleMapsApiKey;
        const restoredProvider = <T extends string>(value: T | undefined, fallback: T): T | undefined =>
          value === 'google' && !hasGoogleKey ? fallback : value;
        const mapProvider = restoredProvider<string>(backupData.user.mapProvider, 'openstreetmap');
        const geocodingProvider = restoredProvider<string>(backupData.user.geocodingProvider, 'nominatim');
        const routingProvider = restoredProvider<string>(backupData.user.routingProvider, 'openrouteservice');

        // Preferences (user_preferences).
        await updateUserPreferences(
          userId,
          {
            activityCategories: backupData.user.activityCategories as Prisma.JsonArray,
            ...(backupData.user.tripTypes ? { tripTypes: backupData.user.tripTypes as Prisma.JsonArray } : {}),
            ...(backupData.user.dietaryPreferences !== undefined
              ? { dietaryPreferences: backupData.user.dietaryPreferences as Prisma.JsonArray }
              : {}),
            ...(backupData.user.useCustomMapStyle !== undefined
              ? { useCustomMapStyle: backupData.user.useCustomMapStyle }
              : {}),
            ...(backupData.user.showBudget !== undefined ? { showBudget: backupData.user.showBudget } : {}),
            ...(mapProvider !== undefined ? { mapProvider } : {}),
            ...(backupData.user.googleMapType !== undefined
              ? { googleMapType: backupData.user.googleMapType }
              : {}),
            ...(geocodingProvider !== undefined ? { geocodingProvider } : {}),
            ...(routingProvider !== undefined ? { routingProvider } : {}),
            ...(backupData.user.baseCurrency !== undefined
              ? { baseCurrency: backupData.user.baseCurrency }
              : {}),
            ...(backupData.user.measurementSystem !== undefined
              ? { measurementSystem: backupData.user.measurementSystem }
              : {}),
            ...(backupData.user.preferredMapsApp !== undefined
              ? { preferredMapsApp: backupData.user.preferredMapsApp }
              : {}),
          },
          tx
        );

        // Integrations (user_integrations).
        await updateUserIntegrations(
          userId,
          {
            immichApiUrl: sanitizedImmichUrl,
            // If we have no Immich URL after sanitization, also clear any existing
            // Immich key — an orphan key without a URL is meaningless and confusing.
            ...(sanitizedImmichUrl ? {} : { immichApiKey: null }),
            llmBaseUrl: sanitizedLlmBaseUrl,
            llmModel: backupData.user.llmModel ?? null,
            ...secretUpdates,
          },
          tx
        );

        // Step 3: Import tags
        const tagMap = new Map<string, number>(); // old name -> new ID
        for (const tag of backupData.tags) {
          const created = await tx.tripTag.create({
            data: {
              userId,
              name: tag.name,
              color: tag.color,
              textColor: tag.textColor,
            },
          });
          tagMap.set(tag.name, created.id);
          stats.tagsImported++;
        }

        // Step 4: Import companions
        const companionMap = new Map<string, number>(); // old name -> new ID
        // A user has at most one "myself" companion (it is also how the trip owner appears in
        // expense splits). A backup companion flagged isMyself therefore maps onto the user's
        // existing one instead of creating a second; with none yet it becomes the one.
        // A backup that (wrongly) flags several companions keeps only its first as "myself"; the
        // rest are restored as ordinary companions so nothing that named them changes meaning.
        let myselfCompanionId = await findOwnerCompanionId(tx, userId);
        let backupMyselfSeen = false;
        for (const companion of backupData.companions) {
          const isMyself = companion.isMyself === true && !backupMyselfSeen;
          if (isMyself) backupMyselfSeen = true;
          if (isMyself && myselfCompanionId !== null) {
            companionMap.set(companion.name, myselfCompanionId);
            continue;
          }
          const created = await tx.travelCompanion.create({
            data: {
              userId,
              name: companion.name,
              email: companion.email,
              phone: companion.phone,
              notes: companion.notes,
              relationship: companion.relationship,
              isMyself,
              linkedUserId: isMyself ? userId : null,
              avatarUrl: sanitizeStoredPath(
                companion.avatarUrl,
                userId,
                'companion.avatarUrl',
                ['avatars'],
                foreignPaths
              ),
              dietaryPreferences: companion.dietaryPreferences || [],
              medicalNotes: companion.medicalNotes ?? null,
              allergies: companion.allergies || [],
            },
          });
          companionMap.set(companion.name, created.id);
          if (isMyself) myselfCompanionId = created.id;
          stats.companionsImported++;
        }

        // Step 5: Import custom location categories
        // isDefault is deliberately forced to false rather than carried over from the
        // backup. A system default category has userId NULL (see schema.prisma), so a
        // row that is both user-owned and isDefault is an invalid state: updateCategory
        // and deleteCategory both filter on `isDefault: false`, which would leave the
        // restored category permanently uneditable and undeletable.
        const locationCategoryMap = new Map<string, number>(); // old name -> new ID
        for (const category of backupData.locationCategories) {
          const created = await tx.locationCategory.create({
            data: {
              userId,
              name: category.name,
              icon: category.icon,
              color: category.color,
              isDefault: false,
            },
          });
          locationCategoryMap.set(category.name, created.id);
        }

        // Step 5b: Import the custom item type registry.
        //
        // isDefault is forced false rather than restored. These rows are
        // user-owned, and `isDefault` is provenance only — it must never gate
        // editing. (Location categories above used to restore isDefault, which
        // left them permanently uneditable; they now force false for the same
        // reason. Do not reintroduce it in either place.)
        const customItemTypeMap = new Map<string, number>(); // name -> new ID
        for (const itemType of backupData.customItemTypes || []) {
          const created = await tx.customItemType.create({
            data: {
              userId,
              name: itemType.name,
              icon: itemType.icon,
              color: itemType.color,
              isDefault: false,
            },
          });
          customItemTypeMap.set(itemType.name, created.id);
        }

        // Step 6: Import global checklists
        for (const checklist of backupData.checklists) {
          await tx.checklist.create({
            data: {
              userId,
              name: checklist.name,
              description: checklist.description,
              type: checklist.type,
              isDefault: checklist.isDefault,
              sortOrder: checklist.sortOrder,
              items: {
                create: checklist.items?.map(item => ({
                  name: item.name,
                  description: item.description,
                  sortOrder: item.sortOrder,
                  isDefault: item.isDefault,
                  isChecked: item.isChecked,
                  checkedAt: item.checkedAt,
                  metadata: item.metadata === null ? Prisma.JsonNull : (item.metadata as Prisma.InputJsonValue | undefined),
                })),
              },
            },
          });
        }

        // Step 6.4: Import loyalty programs. Built before trips so bookings can be re-linked
        // through the old id -> new id map. A program already present (same type, provider and
        // membership number) is reused rather than duplicated during a merge.
        const loyaltyProgramMap = new Map<number, number>(); // old ID -> new ID
        for (const programData of backupData.loyaltyPrograms || []) {
          const existingProgram = await tx.loyaltyProgram.findFirst({
            where: {
              userId,
              type: programData.type,
              providerName: programData.providerName,
              membershipNumber: programData.membershipNumber,
            },
          });
          const programId = existingProgram
            ? existingProgram.id
            : (
                await tx.loyaltyProgram.create({
                  data: {
                    userId,
                    name: programData.name,
                    type: programData.type,
                    providerName: programData.providerName,
                    providerCode: programData.providerCode ?? null,
                    alliance: programData.alliance ?? null,
                    aliases: programData.aliases ?? [],
                    membershipNumber: programData.membershipNumber,
                    tier: programData.tier ?? null,
                    pointsBalance: programData.pointsBalance ?? null,
                    notes: programData.notes ?? null,
                  },
                })
              ).id;
          if (!existingProgram) stats.loyaltyProgramsImported++;
          if (programData.id != null) loyaltyProgramMap.set(programData.id, programId);
        }

        // Step 6.5: Import travel documents (added in v1.1.0)
        // Note: Document numbers in backup are masked, so we don't restore them
        // Users will need to re-enter document numbers after restore for security
        if (backupData.travelDocuments) {
          for (const docData of backupData.travelDocuments) {
            // Check if a similar document already exists (by type + issuing country + name)
            // to avoid creating duplicates during merge
            const existingDoc = await tx.travelDocument.findFirst({
              where: {
                userId,
                type: docData.type,
                issuingCountry: docData.issuingCountry,
                name: docData.name,
              },
            });

            if (!existingDoc) {
              await tx.travelDocument.create({
                data: {
                  userId,
                  type: docData.type,
                  issuingCountry: docData.issuingCountry,
                  issuingCountryCode: deriveCountryCodeFromName(docData.issuingCountryCode, docData.issuingCountry),
                  // Document number is masked in backup, don't restore it
                  // User will need to re-enter after restore
                  documentNumber: null,
                  issueDate: docData.issueDate ? new Date(docData.issueDate) : null,
                  expiryDate: docData.expiryDate ? new Date(docData.expiryDate) : null,
                  name: docData.name,
                  notes: docData.notes,
                  isPrimary: docData.isPrimary,
                  alertDaysBefore: docData.alertDaysBefore,
                },
              });
              stats.travelDocumentsImported++;
            }
          }
        }

        // Step 6.7: Import trip series (added in v1.2.0)
        const seriesMap = new Map<number, number>(); // old ID -> new ID
        if (backupData.tripSeries) {
          for (const seriesData of backupData.tripSeries) {
            const created = await tx.tripSeries.create({
              data: {
                userId,
                name: seriesData.name,
                description: seriesData.description || null,
              },
            });
            seriesMap.set(seriesData.id, created.id);
          }
        }

        // Step 6.8: Import unfiled saved links (inbox links where tripId is null, added in v1.6.0)
        if (backupData.unfiledSavedLinks) {
          for (const linkData of backupData.unfiledSavedLinks) {
            await tx.savedLink.create({
              data: {
                userId,
                tripId: null,
                url: linkData.url,
                title: linkData.title,
                description: linkData.description,
                siteName: linkData.siteName,
                imageUrl: linkData.imageUrl,
                notes: linkData.notes,
                source: linkData.source === 'EMAIL' ? 'EMAIL' : 'MANUAL',
                metadataStatus:
                  linkData.metadataStatus === 'FETCHED' ? 'FETCHED' : 'PENDING',
              },
            });
            stats.savedLinksImported++;
          }
        }

        // Step 7: Import trips with all related data
        // A booking's cost is an expense row (Step D). Its calendar day is resolved on the booking's own
        // zone, then the trip's, then the restoring user's.
        let restoringUserZone: string | null | undefined;
        const bookingZones = (tripZone: string | null | undefined) => async () => {
          if (restoringUserZone === undefined) {
            restoringUserZone =
              (await tx.user.findUnique({ where: { id: userId }, select: { timezone: true } }))?.timezone ?? null;
          }
          return [tripZone ?? null, restoringUserZone];
        };
        for (const tripData of backupData.trips) {
          // Map seriesId from old to new
          const mappedSeriesId = tripData.seriesId ? seriesMap.get(tripData.seriesId) || null : null;

          // Create the trip
          const trip = await tx.trip.create({
            data: {
              userId,
              title: tripData.title,
              description: tripData.description,
              startDate: tripData.startDate ? new Date(tripData.startDate) : null,
              endDate: tripData.endDate ? new Date(tripData.endDate) : null,
              timezone: tripData.timezone,
              status: tripData.status,
              tripType: tripData.tripType || null,
              tripTypeEmoji: tripData.tripTypeEmoji || null,
              privacyLevel: tripData.privacyLevel,
              archived: tripData.archived ?? false,
              coverImagePath: sanitizeStoredPath(
                tripData.coverImagePath,
                userId,
                'trip.coverImagePath',
                ['covers'],
                foreignPaths
              ),
              coverImageThumbnailPath: sanitizeStoredPath(
                tripData.coverImageThumbnailPath,
                userId,
                'trip.coverImageThumbnailPath',
                ['covers'],
                foreignPaths
              ),
              addToPlacesVisited: tripData.addToPlacesVisited,
              excludeFromAutoShare: tripData.excludeFromAutoShare ?? false,
              seriesId: mappedSeriesId,
              seriesOrder: mappedSeriesId ? (tripData.seriesOrder || null) : null,
              budget: tripData.budget != null ? new Prisma.Decimal(tripData.budget) : null,
              budgetCurrency: tripData.budgetCurrency ?? null,
              defaultCurrency: tripData.defaultCurrency ?? null,
              countryCode: tripData.countryCode ?? null,
            },
          });
          stats.tripsImported++;

          // Import locations (build ID mapping)
          const locationMap = new Map<number, number>(); // old ID -> new ID
          for (const locationData of tripData.locations || []) {
            // Find category ID if category exists
            let categoryId = null;
            if (locationData.category) {
              categoryId = locationCategoryMap.get(locationData.category.name) || null;
            }

            const location = await tx.location.create({
              data: {
                tripId: trip.id,
                parentId: null, // Set later in second pass
                name: locationData.name,
                address: locationData.address,
                // Absent in pre-1.8.0 backups: derived from the address text.
                countryCode: deriveLocationCountryCode(locationData.countryCode, locationData.address),
                city: deriveLocationCity(locationData.city, locationData.address),
                latitude: locationData.latitude,
                longitude: locationData.longitude,
                categoryId,
                visitDatetime: locationData.visitDatetime ? new Date(locationData.visitDatetime) : null,
                visitDurationMinutes: locationData.visitDurationMinutes,
                notes: locationData.notes,
                // Absent in older backups: stays unrated. Anything outside 1-5 would violate the
                // CHECK constraint, so it is dropped rather than failing the whole restore.
                rating:
                  Number.isInteger(locationData.rating) && locationData.rating! >= 1 && locationData.rating! <= 5
                    ? locationData.rating
                    : null,
                openingHours: locationData.openingHours,
                openingHoursSource: locationData.openingHoursSource,
                timezone: locationData.timezone,
              },
            });
            if (locationData.id != null) locationMap.set(locationData.id, location.id);
            stats.locationsImported++;
          }

          // Second pass: update parent location IDs
          for (const locationData of tripData.locations || []) {
            if (locationData.parentId && locationData.id != null) {
              const newLocationId = locationMap.get(locationData.id);
              const newParentId = locationMap.get(locationData.parentId);
              if (newLocationId && newParentId) {
                await tx.location.update({
                  where: { id: newLocationId },
                  data: { parentId: newParentId },
                });
              }
            }
          }

          // Import photos
          const photoMap = new Map<number, number>(); // old ID -> new ID
          if (options.importPhotos) {
            for (const photoData of tripData.photos || []) {
              const photo = await tx.photo.create({
                data: {
                  tripId: trip.id,
                  // Backups from an unreleased build used 'google_photos'; those files are local.
                  source: photoData.source === 'google_photos' ? 'local' : photoData.source,
                  immichAssetId: photoData.immichAssetId,
                  googlePhotosId: photoData.googlePhotosId ?? null,
                  localPath: sanitizeStoredPath(
                    photoData.localPath,
                    userId,
                    'photo.localPath',
                    ['photos', 'videos'],
                    foreignPaths
                  ),
                  thumbnailPath: sanitizeStoredPath(
                    photoData.thumbnailPath,
                    userId,
                    'photo.thumbnailPath',
                    ['thumbnails', 'photos'],
                    foreignPaths
                  ),
                  caption: photoData.caption,
                  latitude: photoData.latitude,
                  longitude: photoData.longitude,
                  takenAt: photoData.takenAt ? new Date(photoData.takenAt) : null,
                  isFavorite: photoData.isFavorite ?? false,
                  locationId: photoData.locationId ? locationMap.get(photoData.locationId) ?? null : null,
                },
              });
              if (photoData.id != null) photoMap.set(photoData.id, photo.id);
              stats.photosImported++;
            }

            // Update trip with cover and banner photo IDs after photos are imported
            const newCoverPhotoId = tripData.coverPhotoId ? photoMap.get(tripData.coverPhotoId) : null;
            const newBannerPhotoId = tripData.bannerPhotoId ? photoMap.get(tripData.bannerPhotoId) : null;
            if (newCoverPhotoId || newBannerPhotoId) {
              await tx.trip.update({
                where: { id: trip.id },
                data: {
                  coverPhotoId: newCoverPhotoId || null,
                  bannerPhotoId: newBannerPhotoId || null,
                },
              });
            }
          }

          // Import activities (build ID mapping)
          // The place is the activity's locationId (old id remapped through locationMap)
          const activityMap = new Map<number, number>(); // old ID -> new ID
          for (const activityData of tripData.activities || []) {
            const activity = await tx.activity.create({
              data: {
                tripId: trip.id,
                parentId: null, // Set later in second pass
                locationId: activityData.locationId
                  ? (locationMap.get(activityData.locationId) ?? null)
                  : null,
                name: activityData.name,
                description: activityData.description,
                category: activityData.category,
                allDay: activityData.allDay,
                startTime: activityData.startTime ? new Date(activityData.startTime) : null,
                endTime: activityData.endTime ? new Date(activityData.endTime) : null,
                timezone: activityData.timezone,
                // Files before v1.9.0 carry the cost on the booking; later ones carry it there too
                // (hydrated) plus the expense with its payer/splits/receipt, which updates this row.
                costExpense: await buildBookingCostCreate(
                  tx,
                  trip.id,
                  {
                    kind: 'activity',
                    name: activityData.name,
                    startTime: activityData.startTime ? new Date(activityData.startTime) : null,
                    timezone: activityData.timezone ?? null,
                  },
                  {
                    cost: activityData.cost != null ? new Prisma.Decimal(activityData.cost) : null,
                    currency: activityData.currency,
                    exchangeRate: activityData.exchangeRate != null ? new Prisma.Decimal(activityData.exchangeRate) : null,
                    baseAmount: activityData.baseAmount != null ? new Prisma.Decimal(activityData.baseAmount) : null,
                    baseCurrency: activityData.baseCurrency ?? null,
                  },
                  bookingZones(tripData.timezone)
                ),
                bookingUrl: activityData.bookingUrl,
                bookingReference: activityData.bookingReference,
                notes: activityData.notes,
                manualOrder: activityData.manualOrder,
                dietaryTags:
                  activityData.dietaryTags === null
                    ? Prisma.DbNull
                    : (activityData.dietaryTags as Prisma.InputJsonValue | undefined),
              },
            });
            if (activityData.id != null) activityMap.set(activityData.id, activity.id);
            stats.activitiesImported++;
          }

          // Second pass: update parent activity IDs
          for (const activityData of tripData.activities || []) {
            if (activityData.parentId && activityData.id != null) {
              const newActivityId = activityMap.get(activityData.id);
              const newParentId = activityMap.get(activityData.parentId);
              if (newActivityId && newParentId) {
                await tx.activity.update({
                  where: { id: newActivityId },
                  data: { parentId: newParentId },
                });
              }
            }
          }

          // Names of the backup's locations, for labelling a leg that names its places by location only.
          const locationNameMap = new Map<number, string>();
          for (const locationData of tripData.locations || []) {
            if (locationData.id != null) locationNameMap.set(locationData.id, locationData.name);
          }

          // Import transportation
          const transportationMap = new Map<number, number>(); // old ID -> new ID
          for (const transportData of tripData.transportation || []) {
            const transportation = await tx.transportation.create({
              data: {
                tripId: trip.id,
                type: transportData.type,
                startLocationId: transportData.startLocationId
                  ? locationMap.get(transportData.startLocationId)
                  : null,
                startLocationText: transportData.startLocationText,
                endLocationId: transportData.endLocationId
                  ? locationMap.get(transportData.endLocationId)
                  : null,
                endLocationText: transportData.endLocationText,
                scheduledStart: transportData.scheduledStart ? new Date(transportData.scheduledStart) : null,
                scheduledEnd: transportData.scheduledEnd ? new Date(transportData.scheduledEnd) : null,
                startTimezone: transportData.startTimezone,
                endTimezone: transportData.endTimezone,
                actualStart: transportData.actualStart ? new Date(transportData.actualStart) : null,
                actualEnd: transportData.actualEnd ? new Date(transportData.actualEnd) : null,
                company: transportData.company,
                referenceNumber: transportData.referenceNumber,
                seatNumber: transportData.seatNumber,
                bookingReference: transportData.bookingReference,
                loyaltyProgramId: transportData.loyaltyProgramId
                  ? (loyaltyProgramMap.get(transportData.loyaltyProgramId) ?? null)
                  : null,
                bookingUrl: transportData.bookingUrl,
                costExpense: await buildBookingCostCreate(
                  tx,
                  trip.id,
                  {
                    kind: 'transportation',
                    type: transportData.type,
                    company: transportData.company ?? null,
                    referenceNumber: transportData.referenceNumber ?? null,
                    startLocationText: transportData.startLocationText ?? null,
                    endLocationText: transportData.endLocationText ?? null,
                    startLocation: transportData.startLocationId
                      ? { name: locationNameMap.get(transportData.startLocationId) ?? '' }
                      : null,
                    endLocation: transportData.endLocationId
                      ? { name: locationNameMap.get(transportData.endLocationId) ?? '' }
                      : null,
                    scheduledStart: transportData.scheduledStart ? new Date(transportData.scheduledStart) : null,
                    startTimezone: transportData.startTimezone ?? null,
                  },
                  {
                    cost: transportData.cost != null ? new Prisma.Decimal(transportData.cost) : null,
                    currency: transportData.currency,
                    exchangeRate: transportData.exchangeRate != null ? new Prisma.Decimal(transportData.exchangeRate) : null,
                    baseAmount: transportData.baseAmount != null ? new Prisma.Decimal(transportData.baseAmount) : null,
                    baseCurrency: transportData.baseCurrency ?? null,
                  },
                  bookingZones(tripData.timezone)
                ),
                status: transportData.status,
                delayMinutes: transportData.delayMinutes,
                notes: transportData.notes,
                connectionGroupId: transportData.connectionGroupId,
                isAutoGenerated: transportData.isAutoGenerated,
                calculatedDistance: transportData.calculatedDistance,
                calculatedDuration: transportData.calculatedDuration,
                distanceSource: transportData.distanceSource,
              },
            });
            if (transportData.id != null) transportationMap.set(transportData.id, transportation.id);
            stats.transportationImported++;

            // Import flight tracking if exists
            if (transportData.flightTracking) {
              await tx.flightTracking.create({
                data: {
                  transportationId: transportation.id,
                  flightNumber: transportData.flightTracking.flightNumber,
                  airlineCode: transportData.flightTracking.airlineCode,
                  status: transportData.flightTracking.status,
                  gate: transportData.flightTracking.gate,
                  terminal: transportData.flightTracking.terminal,
                  baggageClaim: transportData.flightTracking.baggageClaim,
                },
              });
            }
          }

          // Import lodging
          // The place is the lodging's locationId (old id remapped through locationMap)
          const lodgingMap = new Map<number, number>(); // old ID -> new ID
          for (const lodgingData of tripData.lodging || []) {
            const lodging = await tx.lodging.create({
              data: {
                tripId: trip.id,
                locationId: lodgingData.locationId
                  ? (locationMap.get(lodgingData.locationId) ?? null)
                  : null,
                type: lodgingData.type,
                name: lodgingData.name,
                address: lodgingData.address,
                checkInDate: new Date(lodgingData.checkInDate),
                checkOutDate: new Date(lodgingData.checkOutDate),
                timezone: lodgingData.timezone,
                confirmationNumber: lodgingData.confirmationNumber,
                loyaltyProgramId: lodgingData.loyaltyProgramId
                  ? (loyaltyProgramMap.get(lodgingData.loyaltyProgramId) ?? null)
                  : null,
                bookingUrl: lodgingData.bookingUrl,
                costExpense: await buildBookingCostCreate(
                  tx,
                  trip.id,
                  {
                    kind: 'lodging',
                    name: lodgingData.name,
                    checkInDate: new Date(lodgingData.checkInDate),
                    timezone: lodgingData.timezone ?? null,
                  },
                  {
                    cost: lodgingData.cost != null ? new Prisma.Decimal(lodgingData.cost) : null,
                    currency: lodgingData.currency,
                    exchangeRate: lodgingData.exchangeRate != null ? new Prisma.Decimal(lodgingData.exchangeRate) : null,
                    baseAmount: lodgingData.baseAmount != null ? new Prisma.Decimal(lodgingData.baseAmount) : null,
                    baseCurrency: lodgingData.baseCurrency ?? null,
                  },
                  bookingZones(tripData.timezone)
                ),
                notes: lodgingData.notes,
              },
            });
            if (lodgingData.id != null) lodgingMap.set(lodgingData.id, lodging.id);
            stats.lodgingImported++;
          }

          // Import booking deadlines. Targets are remapped through the old-id -> new-id
          // maps built above; a deadline whose booking is missing from the backup is skipped.
          // A standalone deadline (no booking) has nothing to remap and is always restored.
          for (const deadlineData of tripData.bookingDeadlines || []) {
            const hasTarget = !!deadlineData.entityType && deadlineData.entityId != null;
            let newTargetId: number | undefined;
            if (hasTarget) {
              const targetMap =
                deadlineData.entityType === 'lodging'
                  ? lodgingMap
                  : deadlineData.entityType === 'transportation'
                    ? transportationMap
                    : activityMap;
              newTargetId = targetMap.get(deadlineData.entityId as number);
              if (!newTargetId) continue;
            }
            await tx.bookingDeadline.create({
              data: {
                tripId: trip.id,
                lodgingId: deadlineData.entityType === 'lodging' ? (newTargetId ?? null) : null,
                transportationId: deadlineData.entityType === 'transportation' ? (newTargetId ?? null) : null,
                activityId: deadlineData.entityType === 'activity' ? (newTargetId ?? null) : null,
                title: deadlineData.title ?? null,
                kind: deadlineData.kind,
                dueAt: new Date(deadlineData.dueAt),
                note: deadlineData.note ?? null,
                dismissedAt: deadlineData.dismissedAt ? new Date(deadlineData.dismissedAt) : null,
              },
            });
          }

          // Import route stops in backup order (which is route order). A location link is
          // remapped through the old-id -> new-id map; one missing from the backup is dropped.
          for (const [position, stopData] of (tripData.stops || []).entries()) {
            await tx.tripStop.create({
              data: {
                tripId: trip.id,
                name: stopData.name,
                latitude: stopData.latitude,
                longitude: stopData.longitude,
                nights: stopData.nights ?? null,
                locationId: stopData.locationId ? locationMap.get(stopData.locationId) ?? null : null,
                position,
              },
            });
          }

          // Import food log entries. Activity/location links are remapped through the
          // old-id -> new-id maps; a link missing from the backup is dropped, not the entry.
          for (const foodData of tripData.foodLogEntries || []) {
            const foodEntry = await tx.foodLogEntry.create({
              data: {
                tripId: trip.id,
                restaurantName: foodData.restaurantName,
                dish: foodData.dish,
                rating: foodData.rating,
                notes: foodData.notes ?? null,
                orderAgain: foodData.orderAgain ?? false,
                date: foodData.date ? new Date(foodData.date) : null,
                activityId: foodData.activityId ? activityMap.get(foodData.activityId) ?? null : null,
                locationId: foodData.locationId ? locationMap.get(foodData.locationId) ?? null : null,
              },
            });

            // Re-attach photos through the old-id -> new-id map; only possible when
            // photos were imported, and a photo missing from the backup is skipped.
            if (options.importPhotos) {
              for (const photoRef of foodData.photos || []) {
                const newPhotoId = photoMap.get(photoRef.photoId);
                if (!newPhotoId) continue;
                await tx.foodLogEntryPhoto.create({
                  data: {
                    entryId: foodEntry.id,
                    photoId: newPhotoId,
                    sortOrder: photoRef.sortOrder ?? 0,
                  },
                });
              }
            }
          }

          // Import journal entries
          const journalMap = new Map<number, number>(); // old ID -> new ID (files from 1.11.0)
          for (const journalData of tripData.journalEntries || []) {
            const journal = await tx.journalEntry.create({
              data: {
                tripId: trip.id,
                locationId: journalData.locationId ? locationMap.get(journalData.locationId) ?? null : null,
                date: journalData.date ? new Date(journalData.date) : null,
                title: journalData.title,
                content: journalData.content,
                entryType: journalData.entryType,
                mood: journalData.mood,
                weatherNotes: journalData.weatherNotes,
              },
            });
            if (journalData.id != null) journalMap.set(journalData.id, journal.id);
            stats.journalEntriesImported++;

            // Link photos
          }

          // Import photo albums
          // Note: Location, Activity, and Lodging associations are now handled via EntityLink system (restored separately below)
          const albumMap = new Map<number, number>(); // old ID -> new ID
          for (const albumData of tripData.photoAlbums || []) {
            const album = await tx.photoAlbum.create({
              data: {
                tripId: trip.id,
                name: albumData.name,
                description: albumData.description,
                coverPhotoId: albumData.coverPhotoId ? photoMap.get(albumData.coverPhotoId) : null,
                immichAlbumId: albumData.immichAlbumId ?? null,
                immichAlbumSyncedAt: albumData.immichAlbumSyncedAt ? new Date(albumData.immichAlbumSyncedAt) : null,
              },
            });
            if (albumData.id != null) albumMap.set(albumData.id, album.id);

            // Link photos to album
            if (albumData.photos && options.importPhotos) {
              for (const photoRef of albumData.photos) {
                const newPhotoId = photoMap.get(photoRef.photoId);
                if (newPhotoId) {
                  await tx.photoAlbumAssignment.create({
                    data: {
                      albumId: album.id,
                      photoId: newPhotoId,
                      sortOrder: photoRef.sortOrder,
                    },
                  });
                }
              }
            }
          }

          // Import weather data.
          // Upsert rather than create: weather_data now has a unique
          // (tripId, date) constraint, and older backups may contain duplicate
          // trip-day rows produced by the pre-constraint insert race. A plain
          // create would abort the whole restore transaction on such a backup.
          for (const weatherData of tripData.weatherData || []) {
            const weatherRow = {
              locationId: weatherData.locationId ? locationMap.get(weatherData.locationId) : null,
              temperatureHigh: weatherData.temperatureHigh,
              temperatureLow: weatherData.temperatureLow,
              conditions: weatherData.conditions,
              precipitation: weatherData.precipitation,
              humidity: weatherData.humidity,
              windSpeed: weatherData.windSpeed,
            };

            await tx.weatherData.upsert({
              where: {
                tripId_date: {
                  tripId: trip.id,
                  date: new Date(weatherData.date),
                },
              },
              create: {
                tripId: trip.id,
                date: new Date(weatherData.date),
                ...weatherRow,
              },
              update: weatherRow,
            });
          }

          // Link tags to trip
          if (tripData.tags) {
            for (const tagName of tripData.tags) {
              const tagId = tagMap.get(tagName);
              if (tagId) {
                await tx.tripTagAssignment.create({
                  data: {
                    tripId: trip.id,
                    tagId,
                  },
                });
              }
            }
          }

          // Link companions to trip
          if (tripData.companions) {
            for (const companionName of tripData.companions) {
              const companionId = companionMap.get(companionName);
              if (companionId) {
                await tx.tripCompanion.create({
                  data: {
                    tripId: trip.id,
                    companionId,
                  },
                });
              }
            }
          }

          // Import trip-specific checklists
          for (const checklistData of tripData.checklists || []) {
            await tx.checklist.create({
              data: {
                userId,
                tripId: trip.id,
                name: checklistData.name,
                description: checklistData.description,
                type: checklistData.type,
                isDefault: checklistData.isDefault,
                sortOrder: checklistData.sortOrder,
                items: {
                  create: checklistData.items?.map(item => ({
                    name: item.name,
                    description: item.description,
                    sortOrder: item.sortOrder,
                    isDefault: item.isDefault,
                    isChecked: item.isChecked,
                    checkedAt: item.checkedAt,
                    metadata: item.metadata === null ? Prisma.JsonNull : (item.metadata as Prisma.InputJsonValue | undefined),
                  })),
                },
              },
            });
          }

          // Import saved links (added in v1.4.0).
          // Must run before EntityLinks so SAVED_LINK references can be remapped.
          const savedLinkMap = new Map<number, number>(); // old ID -> new ID
          for (const linkData of tripData.savedLinks || []) {
            const savedLink = await tx.savedLink.create({
              data: {
                userId,
                tripId: trip.id,
                url: linkData.url,
                title: linkData.title,
                description: linkData.description,
                siteName: linkData.siteName,
                imageUrl: linkData.imageUrl,
                notes: linkData.notes,
                source: linkData.source === 'EMAIL' ? 'EMAIL' : 'MANUAL',
                metadataStatus:
                  linkData.metadataStatus === 'FETCHED' ? 'FETCHED' : 'PENDING',
              },
            });
            if (linkData.id != null) savedLinkMap.set(linkData.id, savedLink.id);
            stats.savedLinksImported++;
          }

          // Import custom items (added in v1.5.0).
          // Must run before EntityLinks so CUSTOM_ITEM references can be remapped.
          const customItemMap = new Map<number, number>(); // old ID -> new ID
          for (const itemData of tripData.customItems || []) {
            const customItem = await tx.customItem.create({
              data: {
                tripId: trip.id,
                // The type travelled by name; an unknown name leaves the item
                // untyped rather than failing the restore.
                typeId: itemData.typeName
                  ? customItemTypeMap.get(itemData.typeName) ?? null
                  : null,
                name: itemData.name,
                notes: itemData.notes,
                allDay: itemData.allDay ?? false,
                startTime: itemData.startTime ? new Date(itemData.startTime) : null,
                endTime: itemData.endTime ? new Date(itemData.endTime) : null,
                timezone: itemData.timezone,
                locationId: itemData.locationId
                  ? locationMap.get(itemData.locationId) ?? null
                  : null,
                costExpense: await buildBookingCostCreate(
                  tx,
                  trip.id,
                  {
                    kind: 'customItem',
                    name: itemData.name,
                    startTime: itemData.startTime ? new Date(itemData.startTime) : null,
                    timezone: itemData.timezone ?? null,
                  },
                  {
                    cost: itemData.cost != null ? new Prisma.Decimal(itemData.cost) : null,
                    currency: itemData.currency,
                    exchangeRate: itemData.exchangeRate != null ? new Prisma.Decimal(itemData.exchangeRate) : null,
                    baseAmount: itemData.baseAmount != null ? new Prisma.Decimal(itemData.baseAmount) : null,
                    baseCurrency: itemData.baseCurrency ?? null,
                  },
                  bookingZones(tripData.timezone)
                ),
                url: itemData.url,
                confirmationNumber: itemData.confirmationNumber,
              },
            });
            if (itemData.id != null) customItemMap.set(itemData.id, customItem.id);
            stats.customItemsImported++;
          }

          // Import trip expenses (added in v1.6.0)
          for (const expenseData of tripData.expenses || []) {
            // Payer and split participants are matched to the freshly created companions by
            // name. One that no longer resolves (missing from the backup) drops out; a split
            // that then no longer adds up is reported as unsplit by settle-up, not guessed at.
            const payerCompanionId = expenseData.paidByCompanionName
              ? companionMap.get(expenseData.paidByCompanionName) ?? null
              : null;
            // The trip owner (the restoring user) is their "myself" companion, created here when
            // the user has none; it is never duplicated (see the companion import above).
            const ownerCompanion = async (): Promise<number> => {
              if (myselfCompanionId === null) myselfCompanionId = await ensureOwnerCompanionId(tx, userId);
              return myselfCompanionId;
            };
            type SplitData = NonNullable<typeof expenseData.splits>[number];
            type SplitRow = { companionId: number; amount: Prisma.Decimal; percentage: Prisma.Decimal | null };
            const mergedSplits = new Map<number, SplitRow>();
            for (const split of expenseData.splits || []) {
              const companionId =
                split.isOwner || !split.companionName
                  ? await ownerCompanion()
                  : companionMap.get(split.companionName);
              if (companionId === undefined) continue;
              const amount = new Prisma.Decimal((split as SplitData).amount);
              const percentage = split.percentage != null ? new Prisma.Decimal(split.percentage) : null;
              // A person appears once per expense. An old backup may list the owner twice (as the
              // owner and as their own "myself" companion): fold those into one share.
              const prior = mergedSplits.get(companionId);
              mergedSplits.set(
                companionId,
                prior
                  ? {
                      companionId,
                      amount: prior.amount.plus(amount),
                      percentage:
                        prior.percentage || percentage
                          ? (prior.percentage ?? new Prisma.Decimal(0)).plus(percentage ?? 0)
                          : null,
                    }
                  : { companionId, amount, percentage }
              );
            }
            const splitRows = [...mergedSplits.values()];
            const ownerPaid = expenseData.paidByOwner === true && payerCompanionId === null;
            const paidByCompanionId = ownerPaid ? await ownerCompanion() : payerCompanionId;
            const receiptFields = await receipts.prepare(expenseData);

            // v1.9.0: an expense that is the cost of a booking in this file updates the row that
            // booking's import already created, so the booking has exactly one cost row.
            const bookingRef = expenseData.booking;
            const linkedBookingId = bookingRef
              ? ({
                  activity: activityMap,
                  transportation: transportationMap,
                  lodging: lodgingMap,
                  customItem: customItemMap,
                } satisfies Record<BookingKind, Map<number, number>>)[bookingRef.type].get(bookingRef.id)
              : undefined;
            const linkedExpense =
              bookingRef && linkedBookingId !== undefined
                ? await tx.tripExpense.findFirst({
                    where: { [BOOKING_EXPENSE_FK[bookingRef.type]]: linkedBookingId },
                    select: { id: true },
                  })
                : null;
            const expenseFields = {
                ...receiptFields,
                description: expenseData.description,
                category: expenseData.category,
                amount: new Prisma.Decimal(expenseData.amount),
                currency: expenseData.currency ?? null,
                exchangeRate:
                  expenseData.exchangeRate != null
                    ? new Prisma.Decimal(expenseData.exchangeRate)
                    : null,
                baseAmount:
                  expenseData.baseAmount != null
                    ? new Prisma.Decimal(expenseData.baseAmount)
                    : null,
                baseCurrency: expenseData.baseCurrency ?? null,
                date: expenseData.date ? new Date(expenseData.date) : null,
                notes: expenseData.notes ?? null,
                paidByCompanionId,
                splitMethod: splitRows.length > 0 ? expenseData.splitMethod ?? null : null,
                splits: {
                  create: splitRows,
                },
            };
            if (linkedExpense) {
              await tx.tripExpense.update({ where: { id: linkedExpense.id }, data: expenseFields });
            } else {
              await tx.tripExpense.create({
                data: {
                  ...expenseFields,
                  tripId: trip.id,
                  // The booking is gone from the file: keep the money as an ordinary expense.
                  ...(bookingRef && linkedBookingId !== undefined
                    ? { [BOOKING_EXPENSE_FK[bookingRef.type]]: linkedBookingId }
                    : {}),
                },
              });
            }
          }

          // Import settlement payments (v1.10.0). People are matched to the restored companions by
          // name; a payment that no longer names two distinct people is skipped rather than guessed at.
          for (const settlementData of tripData.settlements || []) {
            const personId = async (isOwner: boolean | undefined, name: string | null | undefined) => {
              if (isOwner || !name) {
                if (myselfCompanionId === null) myselfCompanionId = await ensureOwnerCompanionId(tx, userId);
                return myselfCompanionId;
              }
              return companionMap.get(name);
            };
            const fromCompanionId = await personId(settlementData.fromIsOwner, settlementData.fromCompanionName);
            const toCompanionId = await personId(settlementData.toIsOwner, settlementData.toCompanionName);
            const amount = new Prisma.Decimal(settlementData.amount);
            const amountValue = Number(settlementData.amount);
            const date = settlementData.date ? new Date(settlementData.date) : null;
            if (
              fromCompanionId === undefined ||
              toCompanionId === undefined ||
              fromCompanionId === toCompanionId ||
              !(amountValue > 0) ||
              !date ||
              Number.isNaN(date.getTime())
            ) {
              continue;
            }
            await tx.tripSettlement.create({
              data: {
                tripId: trip.id,
                fromCompanionId,
                toCompanionId,
                amount,
                currency: settlementData.currency.toUpperCase().slice(0, 3),
                date,
                notes: settlementData.notes ?? null,
              },
            });
          }

          // Import trip emergency info (added in v1.6.0)
          if (tripData.emergencyInfo) {
            await tx.tripEmergencyInfo.create({
              data: {
                tripId: trip.id,
                insuranceProvider: tripData.emergencyInfo.insuranceProvider ?? null,
                insurancePolicyNumber: tripData.emergencyInfo.insurancePolicyNumber ?? null,
                insuranceAssistancePhone: tripData.emergencyInfo.insuranceAssistancePhone ?? null,
                embassyName: tripData.emergencyInfo.embassyName ?? null,
                embassyPhone: tripData.emergencyInfo.embassyPhone ?? null,
                embassyAddress: tripData.emergencyInfo.embassyAddress ?? null,
                notes: tripData.emergencyInfo.notes ?? null,
              },
            });
          }

          // Import EntityLinks (relationships between entities)
          // Helper function to map old IDs to new IDs based on entity type
          //
          // Note: JOURNAL_ENTRY only remaps for files from 1.11.0, which carry journal entry ids;
          // older files have none, so their journal links cannot be restored.
          const getNewEntityId = (entityType: string, oldId: number): number | null => {
            switch (entityType) {
              case 'LOCATION':
                return locationMap.get(oldId) || null;
              case 'PHOTO':
                return photoMap.get(oldId) || null;
              case 'ACTIVITY':
                return activityMap.get(oldId) || null;
              case 'TRANSPORTATION':
                return transportationMap.get(oldId) || null;
              case 'LODGING':
                return lodgingMap.get(oldId) || null;
              case 'JOURNAL_ENTRY':
                return journalMap.get(oldId) || null;
              case 'PHOTO_ALBUM':
                return albumMap.get(oldId) || null;
              case 'SAVED_LINK':
                return savedLinkMap.get(oldId) || null;
              case 'CUSTOM_ITEM':
                return customItemMap.get(oldId) || null;
              default:
                return null;
            }
          };

          // Older backups express "this entity is at this place" as a link: activity/lodging
          // before v1.7.0, photo and journal entry before v1.11.0. Promote one link per entity
          // (the entity's own relationship first - OCCURRED_AT, TAKEN_AT or DOCUMENTS - then
          // file order) to the entity's locationId and do not restore that link. Other place
          // links stay (RELATED for activity/lodging, unchanged for photo/journal).
          const versionIndex = SUPPORTED_BACKUP_VERSIONS.indexOf(backupData.version);
          type PlaceEntityType = 'ACTIVITY' | 'LODGING' | 'PHOTO' | 'JOURNAL_ENTRY';
          const promotedTypes = new Set<string>();
          if (versionIndex < SUPPORTED_BACKUP_VERSIONS.indexOf('1.7.0')) {
            promotedTypes.add('ACTIVITY');
            promotedTypes.add('LODGING');
          }
          if (versionIndex < SUPPORTED_BACKUP_VERSIONS.indexOf('1.11.0')) {
            promotedTypes.add('PHOTO');
            promotedTypes.add('JOURNAL_ENTRY');
          }
          const legacyPlaceLinks = promotedTypes.size > 0;
          const placeRelationship: Record<PlaceEntityType, string> = {
            ACTIVITY: 'OCCURRED_AT',
            LODGING: 'OCCURRED_AT',
            PHOTO: 'TAKEN_AT',
            JOURNAL_ENTRY: 'DOCUMENTS',
          };
          const placeOf = (
            link: { sourceType: string; sourceId: number; targetType: string; targetId: number }
          ): { entityType: PlaceEntityType; entityId: number; locationId: number } | null => {
            const sourceIsEntity = promotedTypes.has(link.sourceType);
            const targetIsEntity = promotedTypes.has(link.targetType);
            if (sourceIsEntity && link.targetType === 'LOCATION') {
              const entityId = getNewEntityId(link.sourceType, link.sourceId);
              const locationId = getNewEntityId('LOCATION', link.targetId);
              return entityId && locationId
                ? { entityType: link.sourceType as PlaceEntityType, entityId, locationId }
                : null;
            }
            if (link.sourceType === 'LOCATION' && targetIsEntity) {
              const entityId = getNewEntityId(link.targetType, link.targetId);
              const locationId = getNewEntityId('LOCATION', link.sourceId);
              return entityId && locationId
                ? { entityType: link.targetType as PlaceEntityType, entityId, locationId }
                : null;
            }
            return null;
          };
          const promotedPlace = new Map<string, { index: number; locationId: number }>();
          if (legacyPlaceLinks) {
            (tripData.entityLinks || []).forEach((linkData, index) => {
              const place = placeOf(linkData);
              if (!place) return;
              const key = `${place.entityType}:${place.entityId}`;
              const current = promotedPlace.get(key);
              const preferred = placeRelationship[place.entityType];
              const currentIsPreferred =
                current !== undefined &&
                (tripData.entityLinks || [])[current.index].relationship === preferred;
              if (!current || (linkData.relationship === preferred && !currentIsPreferred)) {
                promotedPlace.set(key, { index, locationId: place.locationId });
              }
            });
            for (const [key, chosen] of promotedPlace) {
              const [entityType, entityId] = key.split(':');
              const where = { id: Number(entityId) };
              const data = { locationId: chosen.locationId };
              if (entityType === 'ACTIVITY') await tx.activity.update({ where, data });
              else if (entityType === 'LODGING') await tx.lodging.update({ where, data });
              else if (entityType === 'PHOTO') await tx.photo.update({ where, data });
              else await tx.journalEntry.update({ where, data });
            }
          }

          for (const [linkIndex, linkData] of (tripData.entityLinks || []).entries()) {
            const newSourceId = getNewEntityId(linkData.sourceType, linkData.sourceId);
            const newTargetId = getNewEntityId(linkData.targetType, linkData.targetId);

            let relationship = linkData.relationship;
            if (legacyPlaceLinks) {
              const place = placeOf(linkData);
              if (place) {
                const chosen = promotedPlace.get(`${place.entityType}:${place.entityId}`);
                // The chosen link is the FK now. For an activity or lodging a duplicate of it in the
                // other direction goes too (as in migration 20261120000000); for a photo or journal
                // entry only the chosen link does (migration 20261130000000).
                const dropsDuplicates = place.entityType === 'ACTIVITY' || place.entityType === 'LODGING';
                if (
                  chosen &&
                  (chosen.index === linkIndex || (dropsDuplicates && chosen.locationId === place.locationId))
                ) {
                  continue;
                }
                if (relationship === 'OCCURRED_AT') relationship = 'RELATED';
              }
            }

            // Only create the link if both source and target entities were restored
            if (newSourceId && newTargetId) {
              await tx.entityLink.create({
                data: {
                  tripId: trip.id,
                  sourceType: linkData.sourceType,
                  sourceId: newSourceId,
                  targetType: linkData.targetType,
                  targetId: newTargetId,
                  relationship,
                  sortOrder: linkData.sortOrder,
                  notes: linkData.notes,
                },
              });
            }
          }

          // Import trip languages (added in v1.1.0)
          if (tripData.tripLanguages) {
            for (const langData of tripData.tripLanguages) {
              await tx.tripLanguage.create({
                data: {
                  tripId: trip.id,
                  languageCode: langData.languageCode,
                  language: langData.language,
                },
              });
              stats.tripLanguagesImported++;
            }
          }
        }
      },
      {
        maxWait: 60000, // 60 seconds
        timeout: 600000, // 10 minutes (large dataset restores need more time)
      }
    );

    if (receiptRef.current) {
      stats.receiptsRestored = receiptRef.current.restored;
      stats.receiptsNotRestored = receiptRef.current.notRestored;
    }
    // The replaced expenses are gone: delete their receipt files unless the restore
    // re-attached the same file to a restored expense.
    if (oldReceiptPaths.length > 0) {
      const stillUsed = await prisma.tripExpense.findMany({
        where: { receiptPath: { in: oldReceiptPaths.filter((p): p is string => p !== null) } },
        select: { receiptPath: true },
      });
      const keep = new Set(stillUsed.map((row) => row.receiptPath));
      await deleteReceiptFiles(oldReceiptPaths.filter((p) => !keep.has(p)));
    }

    return {
      success: true,
      message: 'Data restored successfully',
      stats,
    };
  } catch (error) {
    // Rolled back: remove receipt files this restore copied.
    await receiptRef.current?.discardCopies();
    if (error instanceof AppError) throw error;
    console.error('Error restoring from backup:', error);
    // A value outside a column's fixed vocabulary (a status, permission level, photo source...) is a
    // problem with the file, not the server: nothing was restored, say which rule it broke.
    const violated = /violates check constraint "([a-z_]+)"/.exec(error instanceof Error ? error.message : '');
    if (violated) {
      throw new AppError(
        `This backup holds a value that is not allowed (${violated[1]}). Nothing was restored.`,
        400,
        { cause: error }
      );
    }
    throw new AppError(
      `Failed to restore from backup: ${error instanceof Error ? error.message : 'Unknown error'}`,
      500,
      { cause: error }
    );
  }
}

/**
 * Clear all user data (for restore with clearExistingData option)
 */
async function clearUserData(userId: number, tx: TransactionClient) {
  // Delete all trips (cascades to most related entities including tripLanguages)
  await tx.trip.deleteMany({
    where: { userId },
  });

  // Delete trip series
  await tx.tripSeries.deleteMany({
    where: { userId },
  });

  // Delete tags
  await tx.tripTag.deleteMany({
    where: { userId },
  });

  // Delete companions
  await tx.travelCompanion.deleteMany({
    where: { userId },
  });

  // Delete custom location categories
  await tx.locationCategory.deleteMany({
    where: { userId },
  });

  // Delete the custom item type registry. The items themselves live on trips and
  // are already gone via the trip cascade above; this clears the user-level types.
  await tx.customItemType.deleteMany({
    where: { userId },
  });

  // Delete global checklists
  await tx.checklist.deleteMany({
    where: {
      userId,
      tripId: null,
    },
  });

  // Delete travel documents (added in v1.1.0)
  await tx.travelDocument.deleteMany({
    where: { userId },
  });

  // Delete loyalty programs. Bookings that pointed at them are already gone with the trips.
  await tx.loyaltyProgram.deleteMany({
    where: { userId },
  });

  // Delete saved links (added in v1.4.0).
  // Explicit: SavedLink.tripId is SetNull, not Cascade, so deleting trips above
  // leaves links behind in the inbox rather than removing them.
  await tx.savedLink.deleteMany({
    where: { userId },
  });
}

export default {
  restoreFromBackup,
};

import type { IconName } from '../ui/Icon';

/**
 * Get lodging type icon
 */
export function getLodgingIcon(type: string): IconName {
  switch (type) {
    case 'hotel':
      return 'hotel';
    case 'hostel':
      return 'hostel';
    case 'airbnb':
      return 'house';
    case 'vacation_rental':
      return 'cottage';
    case 'camping':
      return 'camping';
    case 'resort':
      return 'resort';
    case 'motel':
      return 'hotel';
    case 'bed_and_breakfast':
      return 'cafe';
    case 'apartment':
      return 'apartment';
    case 'friends_family':
      return 'users';
    default:
      return 'lodging';
  }
}

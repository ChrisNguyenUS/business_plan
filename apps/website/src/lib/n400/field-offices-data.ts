// USCIS field offices that serve residents of the ten states with the largest
// Vietnamese communities. Built from the USCIS ZIP-to-field-office file behind
// the Field Office Locator (field_office_by_zip-08-28-2026.csv): offices are the
// ones assigned to at least one ZIP in the state, busiest first (by ZIP count);
// counties are the six with the most ZIPs assigned to that office.
// Re-check when USCIS publishes a newer CSV (the locator page loads it).
import type { StateCode } from './state-data';

export const FIELD_OFFICES_CHECKED_ON = '2026-12-01';
export const FIELD_OFFICE_LOCATOR_URL = 'https://www.uscis.gov/about-us/find-a-uscis-office/field-offices';

export interface FieldOffice {
  name: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  /** Six counties of this state with the most ZIPs assigned to the office. */
  topCounties: string[];
  /** Counties of this state with at least one ZIP assigned to the office. */
  countyCount: number;
}

const o = (name: string, street: string, city: string, state: string, zip: string, topCounties: string[], countyCount: number): FieldOffice =>
  ({ name, street, city, state, zip, topCounties, countyCount });

export const FIELD_OFFICES_BY_STATE: Partial<Record<StateCode, FieldOffice[]>> = {
  CA: [
    o('Sacramento', '650 Capitol Mall', 'Sacramento', 'CA', '95814', ['Sacramento', 'San Joaquin', 'Shasta', 'El Dorado', 'Placer', 'Butte'], 23),
    o('San Francisco', '630 Sansome Street', 'San Francisco', 'CA', '94111', ['Alameda', 'Contra Costa', 'San Francisco', 'Sonoma', 'Marin', 'Humboldt'], 12),
    o('Fresno', '744 P Street, Suite 120', 'Fresno', 'CA', '93721', ['Fresno', 'Kern', 'Tulare', 'Stanislaus', 'Merced', 'Madera'], 11),
    o('San Fernando Valley', '19809 Prairie Street, 1st Floor, Suite 100', 'Chatsworth', 'CA', '91311', ['Los Angeles', 'Ventura', 'Santa Barbara', 'San Luis Obispo'], 4),
    o('Los Angeles', '300 North Los Angeles Street', 'Los Angeles', 'CA', '90012', ['Los Angeles', 'San Bernardino'], 2),
    o('San Bernardino', '995 Hardt Street', 'San Bernardino', 'CA', '92408', ['San Bernardino', 'Riverside', 'Kern'], 3),
    o('San Jose', '1450 Coleman Avenue', 'Santa Clara', 'CA', '95050', ['Santa Clara', 'Monterey', 'Santa Cruz', 'Alameda', 'San Mateo', 'San Benito'], 8),
    o('San Diego', '1325 Front Street', 'San Diego', 'CA', '92101', ['San Diego'], 1),
    o('Los Angeles County', '300 North Los Angeles Street', 'Los Angeles', 'CA', '90012', ['Los Angeles'], 1),
    o('Santa Ana', '34 Civic Center Plaza', 'Santa Ana', 'CA', '92701', ['Orange'], 1),
    o('Imperial', '509 Industry Way', 'Imperial', 'CA', '92251', ['Imperial'], 1),
  ],
  TX: [
    o('Dallas', '6500 Campus Circle Drive East', 'Irving', 'TX', '75063', ['Dallas', 'Tarrant', 'Denton', 'Collin', 'Smith', 'Grayson'], 84),
    o('San Antonio', '20760 North US Highway 281', 'San Antonio', 'TX', '78258', ['Bexar', 'Travis', 'Nueces', 'McLennan', 'Williamson', 'Bell'], 78),
    o('Houston', '810 Gears Road, Suite 100', 'Houston', 'TX', '77067', ['Harris', 'Montgomery', 'Fort Bend', 'Jefferson', 'Galveston', 'Brazoria'], 30),
    o('El Paso', '1545 Hawkins Boulevard', 'El Paso', 'TX', '79925', ['El Paso', 'Ector', 'Midland', 'Brewster', 'Pecos', 'Reeves'], 16),
    o('Oklahoma City', '3101 Technology Drive', 'Edmond', 'OK', '73013', ['Potter', 'Lubbock', 'Randall', 'Lamb', 'Hockley', 'Gray'], 49),
    o('Rio Grande Valley', '2800 W Trenton Road, Suite 3000', 'Edinburg', 'TX', '78539', ['Hidalgo', 'Cameron', 'Starr', 'Willacy', 'Kleberg', 'Brooks'], 7),
  ],
  WA: [
    o('Seattle', '12500 Tukwila International Boulevard', 'Seattle', 'WA', '98168', ['King', 'Pierce', 'Snohomish', 'Kitsap', 'Lewis', 'Grays Harbor'], 15),
    o('Spokane', 'US Courthouse, 920 West Riverside Drive, Room 691', 'Spokane', 'WA', '99201', ['Spokane', 'Whitman', 'Okanogan', 'Stevens', 'Lincoln', 'Ferry'], 12),
    o('Yakima', '415 North Third Street', 'Yakima', 'WA', '98901', ['Yakima', 'Grant', 'Chelan', 'Klickitat', 'Benton', 'Kittitas'], 8),
    o('Portland', '1455 NW Overton Street, Suite 1', 'Portland', 'OR', '97209', ['Clark', 'Cowlitz', 'Skamania', 'Wahkiakum', 'Klickitat'], 5),
  ],
  FL: [
    o('Tampa', '5629 Hoover Boulevard', 'Tampa', 'FL', '33634', ['Hillsborough', 'Pinellas', 'Polk', 'Pasco', 'Manatee', 'Citrus'], 10),
    o('Orlando', '6680 Corporate Centre Boulevard', 'Orlando', 'FL', '32822', ['Orange', 'Brevard', 'Volusia', 'Marion', 'Lake', 'Seminole'], 9),
    o('Jacksonville', '4121 Southpoint Boulevard', 'Jacksonville', 'FL', '32216', ['Duval', 'Alachua', 'Leon', 'Putnam', 'Clay', 'Saint Johns'], 25),
    o('West Palm Beach', '9300 Belvedere', 'West Palm Beach', 'FL', '33411', ['Palm Beach', 'Saint Lucie', 'Indian River', 'Martin', 'Highlands', 'Okeechobee'], 7),
    o('Montgomery', '3381 Atlanta Highway', 'Montgomery', 'AL', '36109', ['Escambia', 'Okaloosa', 'Bay', 'Jackson', 'Santa Rosa', 'Walton'], 12),
    o('Ft. Myers', '4220 Executive Circle Suite 1', 'Fort Myers', 'FL', '33916', ['Lee', 'Collier', 'Charlotte', 'Sarasota', 'DeSoto', 'Hendry'], 6),
    o('Oakland Park', '4451 NW 31st Avenue', 'Fort Lauderdale', 'FL', '33309', ['Broward'], 1),
    o('Kendall', '14675 SW 120th Street', 'Miami', 'FL', '33186', ['Miami-Dade', 'Monroe'], 2),
    o('Miami', '8801 NW 7th Avenue', 'Miami', 'FL', '33150', ['Miami-Dade'], 1),
    o('Hialeah', '5880 NW 183rd Street', 'Hialeah', 'FL', '33015', ['Miami-Dade', 'Broward'], 2),
  ],
  VA: [
    o('Norfolk', '5678 East Virginia Beach Boulevard', 'Norfolk', 'VA', '23502', ['Accomack', 'Richmond City', 'Norfolk City', 'Virginia Beach City', 'Henrico', 'Mathews'], 57),
    o('Washington', '2675 Prosperity Avenue, MS2480', 'Fairfax', 'VA', '20598', ['Fairfax', 'Loudoun', 'Arlington', 'Fauquier', 'Prince William', 'Augusta'], 38),
    o('Charlotte', '201 Regency Executive Park Drive', 'Charlotte', 'NC', '28217', ['Roanoke City', 'Tazewell', 'Buchanan', 'Montgomery', 'Botetourt', 'Franklin'], 26),
    o('Raleigh-Durham', '301 Roycroft Drive', 'Durham', 'NC', '27703', ['Pittsylvania', 'Bedford', 'Charlotte', 'Halifax', 'Lynchburg City', 'Rockbridge'], 16),
  ],
  GA: [
    o('Atlanta', '2150 Parklake Drive NE', 'Atlanta', 'GA', '30345', ['Fulton', 'DeKalb', 'Cobb', 'Gwinnett', 'Bibb', 'Richmond'], 110),
    o('Montgomery', '3381 Atlanta Highway', 'Montgomery', 'AL', '36109', ['Muscogee', 'Dougherty', 'Colquitt', 'Thomas', 'Decatur', 'Harris'], 29),
    o('Jacksonville', '4121 Southpoint Boulevard', 'Jacksonville', 'FL', '32216', ['Lowndes', 'Glynn', 'Coffee', 'Camden', 'Ware', 'Wayne'], 21),
    o('Charleston', '1821 Sam Rittenberg Boulevard', 'Charleston', 'SC', '29407', ['Chatham', 'Liberty', 'Effingham', 'McIntosh', 'Bryan', 'Long'], 6),
  ],
  PA: [
    o('Philadelphia', '30 North 41st Street', 'Philadelphia', 'PA', '19104', ['Philadelphia', 'Montgomery', 'Lancaster', 'Bucks', 'Chester', 'Luzerne'], 42),
    o('Pittsburgh', 'Penn Center East, Building 7, 777 Penn Center Boulevard, Suite 600', 'Pittsburgh', 'PA', '15235', ['Allegheny', 'Westmoreland', 'Fayette', 'Washington', 'Cambria', 'Clearfield'], 22),
    o('Buffalo', '306 Delaware Avenue', 'Buffalo', 'NY', '14202', ['Erie', 'Warren', 'McKean'], 3),
  ],
  MA: [
    o('Boston', 'John F. Kennedy Federal Building, 15 New Sudbury St., Room E-160', 'Boston', 'MA', '02203', ['Plymouth', 'Barnstable', 'Middlesex', 'Suffolk', 'Norfolk', 'Bristol'], 10),
    o('Lawrence', '280 Merrimack Street, 6th Floor, Suite 610', 'Lawrence', 'MA', '01843', ['Worcester', 'Middlesex', 'Hampden', 'Essex', 'Berkshire', 'Franklin'], 7),
  ],
  NY: [
    o('Albany', '500 New Karner Road, Third Floor', 'Albany', 'NY', '12205', ['Albany', 'Ulster', 'Orange', 'Sullivan', 'Dutchess', 'Greene'], 18),
    o('Syracuse', '213 South Salina Street', 'Syracuse', 'NY', '13202', ['Onondaga', 'Oneida', 'Jefferson', 'Delaware', 'Broome', 'Otsego'], 17),
    o('Buffalo', '306 Delaware Avenue', 'Buffalo', 'NY', '14202', ['Erie', 'Monroe', 'Chautauqua', 'Cattaraugus', 'Allegany', 'Steuben'], 15),
    o('New York', 'Jacob Javits Federal Building, 26 Federal Plaza, 3rd Floor Room 3-120', 'New York', 'NY', '10278', ['New York', 'Westchester', 'Rockland', 'Bronx'], 4),
    o('Long Island', '30 Barretts Avenue', 'Holtsville', 'NY', '11742', ['Suffolk', 'Nassau', 'Queens'], 3),
    o('Burlington', '463 Mountain View Drive, Suite 200', 'Colchester', 'VT', '05446', ['Saint Lawrence', 'Clinton', 'Franklin', 'Essex'], 4),
    o('Queens', '31-00 47th Avenue, 5th Floor, Room 5001', 'Long Island City', 'NY', '11101', ['Queens', 'Bronx'], 2),
    o('Brooklyn', '532 Fulton Street, Suite 1, 4th Floor', 'Brooklyn', 'NY', '11201', ['Kings', 'Richmond', 'Queens'], 3),
  ],
  LA: [
    o('New Orleans', '1250 Poydras Street, Suite 1800', 'New Orleans', 'LA', '70113', ['Orleans', 'Caddo', 'East Baton Rouge', 'Jefferson', 'Rapides', 'Calcasieu'], 64),
  ],
};

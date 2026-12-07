export interface Facility {
    id: string;
    name: string;
}

export interface CreateCycleInput {
    name: string;
    code?: string;
    description?: string;
    startDate: string; // ISO date
    endDate: string;
    facilityIds?: string[];
    thematicAreas: string[];
}
/* =========================================================
   Global Concepts Media Operating System
   File: tests/prospectIntelligenceSourceSemantics.test.js
   Version: 1.1.3
   Status: Regression Test
   Purpose: Lock source-aware Prospect Intelligence and prevent
            unrelated service-label contamination.
   ========================================================= */

import assert from "node:assert/strict";
import {
  classifyProspectSource,
  enforceProspectSourceSemantics
} from "../routes/prospectIntelligence.js";
import { buildBusinessIntelligenceRecord } from "../shared/engines/businessIntelligenceRecord.js";

assert.equal(classifyProspectSource({source:"Existing Relationship"},0),"relationship");
assert.equal(classifyProspectSource({source:"Referral / Relationship"},0),"relationship");
assert.equal(classifyProspectSource({source:"Magazine Advertisement"},0),"advertisement");
assert.equal(classifyProspectSource({source:"Google Search"},0),"research");

const record=buildBusinessIntelligenceRecord({
  websiteUrl:"https://example.com/",
  suppliedBusinessName:"Rolling Suds of Melbourne - Palm Bay",
  prospectContext:{source:"Existing Relationship",location:"Melbourne / Palm Bay / Brevard County"},
  websiteEvidence:{
    status:"complete",
    websiteUrl:"https://example.com/",
    title:"Rolling Suds of Melbourne - Palm Bay | Pressure Washing",
    metaDescription:"Residential and commercial pressure washing and exterior cleaning in Brevard County.",
    identifiedBusinessName:"Rolling Suds of Melbourne - Palm Bay",
    identifiedIndustry:"Exterior Cleaning / Pressure Washing",
    identifiedMarket:"Melbourne / Palm Bay / Brevard County",
    visibleText:"Residential house washing. Commercial pressure washing. Exterior cleaning for property managers, HOAs, apartment communities, builders and commercial properties. Irrigation Medical Services Real Estate Restaurant.",
    headings:["Commercial Pressure Washing","Residential House Washing","Irrigation","Medical Services","Real Estate","Restaurant"],
    callsToAction:["Get Quote"]
  },
  advertisementEvidence:{
    status:"not_provided",imageCount:0,visibleBusinessName:"Rolling Suds of Melbourne - Palm Bay",
    visibleServices:[],audienceSignals:[],geographicSignals:[],callsToAction:[],
    uncertainties:["No advertisement image was supplied."],confidence:"Low"
  }
});

assert.equal(record.identity.industry,"Exterior Cleaning / Pressure Washing");
assert.ok(record.services.primaryServices.some(x=>/pressure washing/i.test(x)));
assert.ok(record.services.primaryServices.some(x=>/house washing/i.test(x)));
assert.ok(!record.services.primaryServices.some(x=>/irrigation|medical|real estate|restaurant/i.test(x)));
assert.ok(!record.services.primaryServices.some(x=>/free.*quote|power washing company/i.test(x)));
assert.match(record.identity.targetCustomer,/property managers/i);
assert.match(record.identity.targetCustomer,/HOAs/i);

const enforced=enforceProspectSourceSemantics({
  brief:{
    productsAndServices:["Irrigation","Medical Services","Commercial Pressure Washing"],
    websiteObservations:["Advertisement offer: Unknown","Website status: complete."],
    growthOpportunities:["Compare the advertisement promise with the landing page.","Verify lead attribution."],
    humanVerificationChecklist:["Open the advertisement QR code.","Check calls and forms."],
    personalizedOutreachInsights:["Lead with the advertisement you received."],
    firstContactEmail:{subject:"Ad",body:"I received your advertisement."},
    discoveryCallScript:{opening:"I received your advertisement.",questions:[]},
    prospectIntelligence:{}
  },
  prospectSourceMode:"relationship",
  prospectContext:{source:"Existing Relationship",contactName:"Elizabeth Smith",evidenceDescription:"Elizabeth contacted GCM directly."},
  businessName:"Rolling Suds of Melbourne - Palm Bay",
  websiteUrl:"https://example.com/",
  advertisementEvidence:{status:"not_provided",imageCount:0},
  businessIntelligenceRecord:record
});

assert.deepEqual(enforced.productsAndServices,record.services.primaryServices);
assert.doesNotMatch(enforced.firstContactEmail.body,/advertisement/i);
assert.doesNotMatch(enforced.discoveryCallScript.opening,/advertisement/i);
assert.ok(enforced.discoveryCallScript.questions.every(x=>!/campaign|qr code|advertisement/i.test(x)));
assert.doesNotMatch(enforced.discoveryCallScript.nextStep,/campaign|landing page|qr code/i);
assert.doesNotMatch(enforced.discoveryCallScript.positioningStatement,/advertiser/i);
assert.ok(enforced.missingInformation.every(x=>!/campaign|advertisement|qr code/i.test(x)));
assert.ok(!enforced.websiteObservations.some(x=>/advertisement/i.test(x)));
assert.match(enforced.prospectIntelligence.advertisementAssessment,/No advertisement evidence was supplied/i);
assert.match(enforced.prospectIntelligence.recommendedFirstContact,/existing relationship/i);


 
// Regression: generic plumbing scheduling and website "Menu" navigation
// must not select the automotive or restaurant service playbooks.
const plumbingRecord = buildBusinessIntelligenceRecord({
  websiteUrl:"https://www.hhplumb.com/",
  suppliedBusinessName:"H&H Plumbing Contractors, Inc.",
  prospectContext:{source:"Direct Mail Postcard",location:"Melbourne, FL"},
  websiteEvidence:{
    status:"complete",websiteUrl:"https://www.hhplumb.com/",
    identifiedBusinessName:"H&H Plumbing Contractors, Inc.",
    identifiedIndustry:"",
    title:"H&H Plumbing Contractors | Plumbing Services in Melbourne, FL",
    metaDescription:"Plumbing repairs, repiping, and water heater services.",
    visibleText:"Call H&H Plumbing to schedule service or request a free estimate. Menu. Plumbing repairs, drain cleaning, and water heaters. Quick & Easy Financing Options.",
    headings:["Menu","Schedule Service","Plumbing","Electrical","Plumbing Repairs","Quick & Easy Financing Options","Do you offer financing for larger plumbing projects?","Request an Estimate"],
    callsToAction:["Book Appointment","Call"]
  },
  advertisementEvidence:{status:"not_provided",imageCount:0,visibleServices:[],audienceSignals:[],geographicSignals:[],callsToAction:[]}
});
assert.equal(plumbingRecord.identity.industry,"Plumbing");
assert.ok(plumbingRecord.services.primaryServices.includes("Plumbing"));
assert.ok(plumbingRecord.services.primaryServices.includes("Electrical"));
assert.ok(!plumbingRecord.services.primaryServices.some(x=>/financ|payment plan|\?/i.test(x)));
assert.ok(!plumbingRecord.services.primaryServices.some(x=>/automotive|restaurant/i.test(x)));


// Additional source guardrail: explicit advertising-service labels must not
// push financing promotions or customer questions into the service list.
const plumbingWithOffers = buildBusinessIntelligenceRecord({
  websiteUrl:"https://example-plumbing.com/",
  suppliedBusinessName:"Example Plumbing",
  websiteEvidence:{
    status:"complete",websiteUrl:"https://example-plumbing.com/",
    title:"Example Plumbing",visibleText:"Professional plumbing and electrical repairs.",
    headings:["Plumbing Repairs","Ask about financing","Do you offer financing for plumbing projects?"]
  },
  advertisementEvidence:{
    status:"complete",imageCount:1,
    visibleServices:["Payment Plans Available","Quick & Easy Financing Options","Plumbing"]
  }
});
assert.equal(plumbingWithOffers.identity.industry,"Plumbing");
assert.ok(plumbingWithOffers.services.primaryServices.includes("Plumbing"));
assert.ok(!plumbingWithOffers.services.primaryServices.some(x=>/financ|payment plan|\?/i.test(x)));


 
// Regression: custom closet design and product navigation evidence must not
// become an unknown industry or an empty Products and Services list.
const closetRecord = buildBusinessIntelligenceRecord({
  websiteUrl:"https://www.artisticcloset.com/",
  suppliedBusinessName:"Artistic Closet Designs Inc.",
  prospectContext:{source:"Direct Mail Postcard",location:"Melbourne, FL — Brevard & Indian River Counties"},
  websiteEvidence:{
    status:"complete",
    websiteUrl:"https://www.artisticcloset.com/",
    title:"Artistic Closet Designs Inc. | Closets, Garages, Pantries",
    metaDescription:"Custom closet designs, garage organization, pantry design and Murphy beds.",
    visibleText:"Request a Free Consultation. Artistic Closet Designs. Closets, Garages, Pantries, Murphy Beds.",
    headings:["Closets","Garages","Pantries","Murphy Beds","Accessories","Request Free Consultation"],
    callsToAction:["Request Free Consultation"]
  },
  advertisementEvidence:{
    status:"not_provided",imageCount:0,visibleServices:[],audienceSignals:[],geographicSignals:[],callsToAction:[]
  }
});
assert.equal(closetRecord.identity.industry,"Custom Closet Design & Storage Solutions");
assert.ok(closetRecord.services.primaryServices.includes("Custom Closet Design"));
assert.ok(closetRecord.services.primaryServices.includes("Garage Organization"));
assert.ok(closetRecord.services.primaryServices.includes("Pantry Organization"));
assert.ok(closetRecord.services.primaryServices.includes("Murphy Beds"));
assert.ok(!closetRecord.services.primaryServices.some(x=>/free consultation|accessories|automotive|restaurant/i.test(x)));

// Even a sparse website extract with a descriptive business title
// should return a legitimate industry instead of "Requires verification".
const sparseClosetRecord = buildBusinessIntelligenceRecord({
  websiteUrl:"https://www.artisticcloset.com/",
  suppliedBusinessName:"Artistic Closet Designs Inc.",
  websiteEvidence:{
    status:"complete",
    title:"Artistic Closet Designs Inc.",
    visibleText:"Request Free Consultation",
    headings:["Closets","Garages","Pantries"]
  },
  advertisementEvidence:{status:"not_provided",visibleServices:[]}
});
assert.equal(sparseClosetRecord.identity.industry,"Custom Closet Design & Storage Solutions");
assert.ok(sparseClosetRecord.services.primaryServices.includes("Custom Closet Design"));
assert.ok(sparseClosetRecord.services.primaryServices.includes("Closets"));
assert.ok(sparseClosetRecord.services.primaryServices.includes("Garages"));
assert.ok(sparseClosetRecord.services.primaryServices.includes("Pantries"));
assert.ok(!sparseClosetRecord.services.primaryServices.some(x=>/consultation/i.test(x)));

const dealerRecord = buildBusinessIntelligenceRecord({
  websiteUrl:"https://example-dealer.com/",
  suppliedBusinessName:"Example Auto Dealer",
  prospectContext:{source:"Advertisement",location:"Melbourne, FL"},
  websiteEvidence:{
    status:"complete",websiteUrl:"https://example-dealer.com/",
    title:"Example Auto Dealer | New Vehicles",
    visibleText:"Browse our vehicle inventory and new vehicles. Schedule vehicle service at the automotive service center. Trade-in available.",
    headings:["New Vehicles","Automotive Service"],
    callsToAction:["Schedule Vehicle Service"]
  },
  advertisementEvidence:{status:"not_provided",imageCount:0,visibleServices:[],audienceSignals:[],geographicSignals:[],callsToAction:[]}
});
assert.equal(dealerRecord.identity.industry,"Automotive Dealership");
assert.ok(dealerRecord.services.primaryServices.includes("Automotive Service"));

const restaurantRecord = buildBusinessIntelligenceRecord({
  websiteUrl:"https://example-diner.com/",
  suppliedBusinessName:"Example Diner",
  websiteEvidence:{
    status:"complete",websiteUrl:"https://example-diner.com/",
    title:"Example Diner Restaurant",
    visibleText:"Visit our restaurant for family dining. Browse food and drink.",
    headings:["Restaurant","Dining"],
    callsToAction:["Reserve a Table"]
  },
  advertisementEvidence:{status:"not_provided",imageCount:0,visibleServices:[],audienceSignals:[],geographicSignals:[],callsToAction:[]}
});
assert.equal(restaurantRecord.identity.industry,"Restaurant and Hospitality");

console.log("PASS Prospect Intelligence source semantics, plumbing, automotive, and restaurant regression tests.");

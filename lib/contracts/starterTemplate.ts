// The starter contract template: the photographer's own Portrait Photography
// Services Agreement, as they supplied it on 2026-12-09. The wording is
// theirs and is not edited here. The only additions are the six fields that
// stand where their copy had blanks ([EFFECTIVE_DATE], [CLIENT_NAME],
// [CLIENT_ADDRESS], [PHOTOGRAPHER_NAME], [PHOTOGRAPHER_EMAIL], [CLIENT_EMAIL]).
// A test compares this text with the supplied copy, word for word.
//
// It is offered once, when no template exists yet; after that the template in
// the database is the one in use, and this file is never read again.

export const STARTER_TEMPLATE_NAME = "Portrait Photography Services Agreement";

/** The fields added where the supplied copy had a blank. */
export const STARTER_TEMPLATE_ADDED_FIELDS = ["EFFECTIVE_DATE", "CLIENT_NAME", "CLIENT_ADDRESS", "PHOTOGRAPHER_NAME", "PHOTOGRAPHER_EMAIL", "CLIENT_EMAIL"] as const;

export const STARTER_TEMPLATE_BODY = `Portrait Photography Services Agreement

THIS AGREEMENT is made as of [EFFECTIVE_DATE] (the “Effective Date”) between [CLIENT_NAME] with a primary contact address of [CLIENT_ADDRESS] (“Client”), and [PHOTOGRAPHER_NAME] (“Photographer”).

1. Engagement of Photographer

1.1 Services. Subject to the terms set out herein, Client engages Photographer to provide, and Photographer agrees to provide, the photography services described in this Section 1.1 (the “Services”) in connection with the portrait session of [SESSION_TYPE] “Portrait Session”).

Date and time of Portrait Session: [SESSION_DATE] at [SESSION_TIME]
Location of Portrait Session: [SESSION_LOCATION]
Description of Services:

* [DESCRIPTION_OF_SERVICES]

As part of the Services, the Photographer will produce or take similar action to create materials from Images and provide related deliverables (as set out above) pursuant to the provision of the Services (“Work Product”). “Images” means photographic material, whether still or moving, created by Photographer pursuant to this Agreement and includes digital files and prints upon purchasing request.

1.2 Exclusivity. Client acknowledges and agrees that Photographer will be the exclusive provider of the Services in the Portrait Session, unless otherwise agreed to by the parties in writing.

2. Fees and Payment

2.1 Fees. Client will pay Photographer the fees set out herein in this Section 2.1 (“Fees”), including any applicable federal or state/provincial sales or value-added taxes due on such Fees.

* Total Fee for Services: [TOTAL_FEE]
* Retainer due upon signing: [RETAINER]
* Remaining amount due on [FINAL_DATE]: [REMAINING]

2.2 Retainer. Client acknowledges and agrees that the retainer amount set out above is due upon the signing of this Agreement and is not refundable (“Retainer”), so as to fairly compensate Photographer for committing his/her time to provide the Services and turning down other potential projects or clients. Both parties agree that the Retainer will be credited towards the total Fees payable by Client.

3. Client Responsibilities

3.1 Expenses. Client will provide the means of travel or be responsible for reasonable travel expenses incurred by Photographer that are necessary for the performance of the Services or travel that is otherwise requested by Client.

3.2 Waiver. Client (on behalf of himself/herself and any other participant whose image or recording may be captured by the Services) hereby waives all rights and claims, and releases Photographer from any claim or cause of action, whether now known or unknown, relating to the sale, display, license, use and exploitation of Images pursuant to this Agreement.

4. Artistic Release

4.1 Consistency. Photographer will use reasonable efforts to ensure that the Services are produced in a style consistent with Photographer’s current portfolio, and Photographer will use reasonable efforts to consult with Client and incorporate any reasonable suggestions.

4.2 Style. Client acknowledges and agrees that:

* Client has reviewed Photographer’s previous work and portfolio and has a reasonable expectation that Photographer will perform the Services in a similar style
* Photographer will use its artistic judgement when providing the Services, and shall have final say regarding the aesthetic judgement and artistic quality of the Services; and
* Disagreement with Photographer’s aesthetic judgement or artistic ability are not valid reasons for termination of this Agreement or request of any monies returned.

5. Artistic Release

5.1 Consistency. Photographer will use reasonable efforts to ensure that the Services are produced in a style consistent with Photographer’s current portfolio, and Photographer will use reasonable efforts to consult with Client and incorporate any reasonable suggestions.

5.2 Style. Client acknowledges and agrees that:

* Client has reviewed Photographer’s previous work and portfolio and has a reasonable expectation that Photographer will perform the Services in a similar style
* Photographer will use its artistic judgement when providing the Services, and shall have final say regarding the aesthetic judgement and artistic quality of the Services; and
* Disagreement with Photographer’s aesthetic judgement or artistic ability are not valid reasons for termination of this Agreement or request of any monies returned.

6. Term and Termination

6.1 Term. This Agreement will begin on the Effective Date and continue until the latter of (i) the date where all outstanding Fees under this Agreement are paid in full; or (ii) the date where all final Work Product has been delivered (“Term”).

6.2 Cancellation. Client may terminate the Agreement (“Cancellation”) and/or reschedule the Services (“Rescheduling”) by providing Photographer with written notice no later than [5 days] before the original date of the Portrait Session (the “Minimum Notice”). Client acknowledges and agrees that Client is not relieved of any payment obligations for Cancellations and Rescheduling unless the Minimum Notice in accordance with this Article 6 is duly provided or unless the parties otherwise agree in writing.

6.3 Rescheduling. In the event of Rescheduling, Photographer will use commercially reasonable efforts to accommodate Client’s change. If Photographer is not able to accommodate Client’s change despite using commercially reasonable efforts, the parties agree that such Rescheduling will be deemed as Cancellation by Client and that Photographer will be under no obligation to perform the Services other than on the original date of the Portrait Session.

6.4 No Refund. Client acknowledges and agrees that Cancellation by Client will not result in a refund of any fees paid on or prior to the date of Cancellation by Client.

6.5 Late Arrivals. In the event that the Client arrives late by 15 minutes or more to the Portrait Session, an additional fee of $40 will be applied to the total payment due at the end of the photoshoot.

6.6 Replacement. In the event that Photographer is unable to perform the Services, Photographer, subject to Client’s consent, which is not to be reasonably withheld, shall cause a replacement photographer to perform the Services in accordance with the terms of this Agreement. In the event that such consent is not obtained, Photographer shall terminate this Agreement and shall return the Retainer and all fees paid by Client, and thereafter shall have no further liability to Client.

6.7 Deposit Transfer. If either party terminates this contract for any reason and the client still wishes to proceed with the photoshoot, the deposit paid by the client shall be held and may be transferred to another photoshoot to be scheduled at a later date, at the discretion of the photographer. Any additional fees or costs associated with rescheduling or conducting the photoshoot at a later date shall be the responsibility of the client.

6.8 Cancellation Due to Bad Weather. If the photoshoot is cancelled due to inclement weather, the photographer and client will work together to reschedule the session at a later date that is mutually convenient with no cost. In the event that the client wishes to cancel the contract entirely, the deposit paid will be held by the photographer and may be transferred to another photoshoot to be scheduled at a later date, at the discretion of the photographer. The client will be responsible for any additional fees or costs associated with rescheduling or conducting the photoshoot at a later date.

7. Ownership of Work Product by Photographer

7.1 Ownership of Work. Photographer will own all right, title and interest in all Work Product. Client (on behalf of itself and any participants at the Portrait Session) hereby grants Photographer and any of its service providers an exclusive, royalty-free, worldwide, irrevocable, transferable and sublicensable license to use any materials created by Client or attendees, during the performance of the Services, that may be protected by copyright or any intellectual property rights (“Portrait Session Materials”) as part of any Work Product or in connection with the marketing, advertising or promotion of Photographer’s services, including in connection with Photographer’s studio, portfolio, website or social media, in any format or medium. Client acknowledges and affirms that no other person or entity has any rights that may prevent or restrict Photographer from using Portrait Session Materials as provided herein.

8. Limited License to Client

8.1 Personal Use. Photographer hereby grants Client an exclusive, limited, irrevocable, royalty-free, non-transferable and non-sublicensable license to use Work Product for Client’s Personal Use, provided that Client does not remove any attribution notices or copyright notices included by Photographer in any Work Product. “Personal Use” includes, but is not limited to, use (i) of photos on Client’s personal social media pages or profiles; (ii) in Client’s personal creations, such as scrapbooks, albums or personal gifts; (iii) in non-commercial physical display; and (iv) in personal communications, such as family newsletter, email, or holiday card. Client will not make any other use of the Work Product without Photographer’s prior written consent, including but not limited to use of the Work Product for commercial sale.

10. General

10.1 Notice. Parties shall provide effective notice (“Notice”) to each other via either of the following methods of delivery at the date and time which the Notice is sent:

* Photographer’s Email: [PHOTOGRAPHER_EMAIL]
* Client’s Email: [CLIENT_EMAIL]

10.2 Survival. Articles 7, 8, 9 and 10 will survive termination of this Agreement.

10.3 Governing Law. This Agreement will be governed by the laws of [COUNTY]

10.4 Amendment. This Agreement may only be amended, supplemented or otherwise modified by written agreement signed by each of the parties.

10.5 Entire Agreement. This Agreement constitutes the entire agreement between the parties with respect to the Services and supersedes all prior agreements and understandings both formal and informal.

10.6 Severability. If any provision of this Agreement is determined to be illegal, invalid or unenforceable, in whole or in part, by an arbitrator or any court of competent jurisdiction, that provision or part thereof will be severed from this Agreement and the remaining part of such provision and all other provisions will continue in full force and effect.`;

export class ReportInbox {
    submit() {
        return "disabled";
    }
}

export const sameOrigin = () => false;

export const makeReportLimiter = () => () => false;

export const readReportBody = async () => ({
    status: 403
});